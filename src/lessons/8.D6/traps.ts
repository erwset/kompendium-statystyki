/**
 * Lekcja 8.D6 — pułapki: (1) „wszyscy grali w tej samej kolejności — i tak to ci sami ludzie” (uczenie się udaje efekt buildu),
 * (2) „brakuje jednego pomiaru — wyrzucam testera” (brak zależny od wyniku).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, dotRows } from '../../engine/testCard';
import type { Demo, LabelItem, LineSeries, Readout, Trap, Vec3 } from '../../engine/types';
import { friedmanTest, repeatedMeasuresAnova, type TestResult } from '../../stats/htest';
import {
  ALPHA, BUILDS, DROP_CUT, DROP_N, DROP_SHIFT, K, LEARN_PER_ROUND, N, NOISE_BASE, SD_SUBJ, STREAM_TRAP_DROP, STREAM_TRAP_LEARN, STREAM_TRAP_LEARN_WORLDS, alarmsOf, drawDrop, drawWorld, meanOf, type World,
} from './model';
import { at, camFor, centeredActors, fmtPx, rawActors, rawDomain, type Box } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = camFor(AREA);

// ───────────────────────────── pułapka 1: stała kolejność i uczenie się ─────────────────────────────

const T1_WORLDS = 1000;
const T1_CHUNK = 50;
const T1_TOP = bandFromPx(14, 653, 46, 246, CAM, AREA);
const T1_BOTTOM = bandFromPx(14, 653, 256, 420, CAM, AREA);

interface OrderState {
  rows: number[][];
  x: Float64Array;
  rm: TestResult;
  friedman: TestResult;
  w: World;
  worlds: { done: number; rm: number; friedman: number } | null;
}

const orderWorld = (learning: boolean, random: boolean): World => ({ n: N, k: K, step: 0, sdSubj: SD_SUBJ, sdNoise: NOISE_BASE, extra: 0, learn: learning ? LEARN_PER_ROUND : 0, random });

const orderDemo: Demo<OrderState> = {
  intro: `Świat, w którym buildy nie mają żadnego efektu. Włączone uczenie się zdejmuje ${fmtNum(LEARN_PER_ROUND, 1)} ms z każdej kolejnej rundy. Wybierz kolejność i puść ${fmtInt(T1_WORLDS)} światów.`,
  params: [
    { id: 'uczenie', label: `efekt uczenia ${fmtNum(LEARN_PER_ROUND, 1)} ms na rundę (buildy bez efektu)`, kind: 'toggle', default: true },
    { id: 'losowa', label: 'losowa kolejność buildów', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const w = orderWorld(env.params.uczenie === true, env.params.losowa === true);
    const x = drawWorld(w, env.rng(STREAM_TRAP_LEARN));
    const rows = Array.from({ length: w.n }, (_, i) => Array.from({ length: w.k }, (_, j) => x[i * w.k + j]));
    return { rows, x, rm: repeatedMeasuresAnova(rows), friedman: friedmanTest(rows), w, worlds: null };
  },
  view: (s) => {
    const rawBox: Box = { band: T1_TOP, domain: rawDomain(s.x), left: 100, top: 6, bottom: 28, right: 30 };
    const cenBox: Box = { band: T1_BOTTOM, domain: [-1.2, 1.2], left: 100, top: 36, bottom: 6, right: 30 };
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      labels.push({ key: 'w', pos: at(T1_BOTTOM, 326, 178).concat(0) as Vec3, text: `${fmtInt(s.worlds.done)} światów: powtarzane ${fmtPct(s.worlds.rm / d, 1)}, Friedman ${fmtPct(s.worlds.friedman / d, 1)}`, style: 'value', anchor: 'center' });
    }
    return {
      camera: CAM,
      actors: [...rawActors(s.rows, rawBox), ...centeredActors(s.rows, { move: 1, opacity: 1, avg: 1 }, cenBox, rawBox), { kind: 'labels', id: 'p1-worlds', items: labels }],
      caption: 'Jeden świat bez efektu buildów: nitki testerów (góra) i ich odchylenia od własnej średniej (dół).',
    };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'F z powtarzanymi pomiarami (ten świat)', text: fmtFixed(s.rm.statistic, 2), value: s.rm.statistic },
      { label: 'wartość p (ten świat)', text: fmtPx(s.rm.pValue) },
      { label: 'Q Friedmana (ten świat)', text: fmtFixed(s.friedman.statistic, 2), value: s.friedman.statistic },
    ];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      out.push(
        { label: 'odsetek fałszywych alarmów: powtarzane pomiary', text: fmtPct(s.worlds.rm / d, 1), value: s.worlds.rm / d, strong: true },
        { label: 'odsetek fałszywych alarmów: Friedman', text: fmtPct(s.worlds.friedman / d, 1), value: s.worlds.friedman / d, strong: true },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T1_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_LEARN_WORLDS);
        let w = { done: 0, rm: 0, friedman: 0 };
        for (let i = 0; i < T1_WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.w, rng), s.w.n, s.w.k);
          w = { done: w.done + 1, rm: w.rm + (a.rm ? 1 : 0), friedman: w.friedman + (a.friedman ? 1 : 0) };
          if ((i + 1) % T1_CHUNK === 0 && i + 1 < T1_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T1_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: wyrzucam niepełne wiersze ─────────────────────────────

const T2_BAND = bandFromPx(14, 653, 40, 400, CAM, AREA);
const T2_DOMAIN: [number, number] = [-4, 3];
const clampShown = (xs: number[]): number[] => xs.map((v) => Math.min(T2_DOMAIN[1], Math.max(T2_DOMAIN[0], v)));

interface DropState {
  drop: boolean;
  all: number[];
  kept: number[];
}

const dropDemo: Demo<DropState> = {
  intro: `Dla każdego z ${fmtInt(DROP_N)} testerów: zmiana czasu klatki w buildzie ${BUILDS[K - 1]} względem buildu ${BUILDS[0]}. Prawdziwa zmiana to ${fmtNum(DROP_SHIFT, 1)} ms, a u każdego testera gra na buildzie ${BUILDS[K - 1]} ścina się inaczej. Włącz przełącznik i porównaj średnie.`,
  params: [{ id: 'odpadaja', label: `testerzy, u których gra na buildzie ${BUILDS[K - 1]} ścina się o więcej niż ${fmtNum(DROP_CUT, 0)} ms, nie kończą`, kind: 'toggle', default: false }],
  init: (env) => {
    const d = drawDrop(env.rng(STREAM_TRAP_DROP));
    const drop = env.params.odpadaja === true;
    return { drop, all: d.diffs, kept: drop ? d.diffs.filter((_, i) => d.stutter[i] <= DROP_CUT) : d.diffs };
  },
  view: (s) => {
    const rows = dotRows({
      id: 'p2',
      groups: [
        { values: clampShown(s.all), color: 'blue', name: 'wszyscy testerzy' },
        { values: clampShown(s.kept), color: 'orange', name: s.drop ? 'tylko pełne wiersze' : 'pełne wiersze (jak wszyscy)' },
      ],
      domain: T2_DOMAIN,
      band: T2_BAND,
      axisTitle: `zmiana czasu klatki: build ${BUILDS[K - 1]} − build ${BUILDS[0]} (ms)`,
    });
    const means = [meanOf(s.all), meanOf(s.kept)];
    const series: LineSeries[] = means.map((m, g) => ({ key: `m${g}`, points: [[rows.x(m), rows.rowBase[g] - 0.1, 0.05], [rows.x(m), rows.rowTop[g] + 0.25, 0.05]] as Vec3[], color: 'ink', width: 3, tags: [`m${g}`] }));
    const summary = `średnia zmiana: wszyscy ${fmtFixed(means[0], 2)} ms, pełne wiersze ${fmtFixed(means[1], 2)} ms`;
    return {
      camera: CAM,
      actors: [...rows.actors, { kind: 'lines', id: 'p2-marks', series }, { kind: 'labels', id: 'p2-summary', items: [{ key: 's', pos: [T2_BAND.x1, T2_BAND.y1 + 0.2, 0], text: summary, style: 'value', anchor: 'right' }] }],
      caption: 'Niebieski rząd: zmiana u wszystkich testerów. Pomarańczowy: u tych, którzy mają komplet pomiarów.',
    };
  },
  readouts: (s) => {
    const mAll = meanOf(s.all);
    const mKept = meanOf(s.kept);
    const r2 = (x: number): number => Math.round(x * 100) / 100;
    const gap = r2(r2(mAll) - r2(mKept));
    return [
      { label: 'testerzy z kompletem pomiarów', text: `${fmtInt(s.kept.length)} z ${fmtInt(s.all.length)}` },
      { label: 'średnia zmiana: wszyscy testerzy', text: `${fmtFixed(mAll, 2)} ms`, value: mAll },
      { label: 'średnia zmiana: pełne wiersze', text: `${fmtFixed(mKept, 2)} ms`, value: mKept, strong: true },
      { label: 'o ile pełne wiersze wyglądają lepiej', text: `${fmtFixed(gap, 2)} ms`, value: gap },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '8.D6-t1',
    title: 'Stała kolejność buildów',
    claim: '„Wszyscy grali w tej samej kolejności, ale to wciąż ci sami ludzie, więc poza buildem wszystko jest stałe.”',
    body: `Ten sam tester ma stały sprzęt i stałą rękę, ale nie jest stały sam w sobie: z rundy na rundę uczy się trasy, rozgrzewa i nagrzewa komputer. Gdy każdy gra najpierw na buildzie ${BUILDS[0]}, potem na buildzie ${BUILDS[1]}, na końcu na buildzie ${BUILDS[K - 1]}, [[efekt uczenia się]] daje spadek czasu rosnący z kolejnością, dokładnie taki jak poprawa buildów. Analiza wariancji z powtarzanymi pomiarami wycina różnice między testerami, ale kolejności nie widzi. Friedman też nie. Lekarstwo leży w planie badania, nie w teście: losowa kolejność buildów u każdego testera rozrzuca uczenie się po buildach i zamienia je w zwykły szum (zob. 11.4).`,
    watch: `Zostaw włączony efekt uczenia, buildy nie mają żadnego efektu. Puść ${fmtInt(T1_WORLDS)} światów: oba testy alarmują w większości światów. Potem włącz losową kolejność i puść jeszcze raz: odsetki wracają w okolice ${fmtPct(ALPHA)}.`,
    demo: orderDemo,
    fix: { lessonId: '8.C4', text: 'Odwracanie kolejności i uczenie się w danych sparowanych' },
  },
  {
    id: '8.D6-t2',
    title: 'Brakujący pomiar',
    claim: `„Tester T5 nie zagrał na buildzie ${BUILDS[K - 1]}, więc analizuję tylko tych, którzy mają komplet pomiarów.”`,
    body: `Wyrzucenie niepełnych wierszy zakłada, że braki są przypadkowe. Jeśli brak zależy od wyniku (tester przerwał, bo na buildzie ${BUILDS[K - 1]} gra mu się ścinała), pełne wiersze to wybrani szczęśliwcy, u których build akurat działał dobrze: ich średnia zmiana wygląda lepiej, niż byłaby dla wszystkich (zob. 5.12). Test nie ma jak tego zauważyć, bo widzi tylko tych, którzy zostali. Zacznij od policzenia, ilu testerów odpadło i dlaczego; do poważnej analizy użyj modelu, który radzi sobie z brakami (zob. 9.11).`,
    watch: `Włącz przełącznik: testerzy, u których gra na buildzie ${BUILDS[K - 1]} ścina się najmocniej, odpadają, a średnia zmiana na pełnych wierszach robi się lepsza niż wśród wszystkich testerów.`,
    demo: dropDemo,
    fix: { lessonId: '5.12', text: 'Obciążenia doboru: przeżywalność i obcięcie' },
  },
];
