/**
 * Lekcja 8.B8 — pułapki: (1) „KS nieistotny, więc rozkłady są takie same”, (2) „remisy nie przeszkadzają”,
 * (3) „biorę wszystkie klatki — mocniejszy test”.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  ALPHA, BUILDS, FRAME_SESSIONS, FRAME_VALUES, POWER_SIZES, STREAM_POWER, TRUE_GAP, WEEK_N, critical, frameSample, hasTies, ksScan,
  lessonData, pValueOf, powerFor, tieChecks, weekData,
} from './model';
import { ecdfChart } from './scene';

const CAM = flatCamera(22, 14.8, [0, 0, 0]);
const BAND = { x0: -10.2, x1: 10.2, y0: -2.6, y1: 6.6 };
const WORLDS = 1000;
const CHUNK = 50;

function ksReadouts(a: number[], b: number[]): Readout[] {
  const s = ksScan(a, b);
  const checks = tieChecks(a, b);
  const pv = pValueOf(s.m, s.n, s.gap, hasTies(checks) ? checks : undefined);
  const crit = critical(s.m, s.n);
  return [
    { label: 'D (ten świat)', text: fmtFixed(s.d, 2), value: s.d, tag: 'wynik', strong: true },
    { label: `granica ${fmtPct(ALPHA)} dla ${fmtInt(s.m)} + ${fmtInt(s.n)}`, text: fmtFixed(crit.d, 2), value: crit.d },
    { label: `wartość p (${pv.exact ? 'dokładnie' : 'przybliżenie'})`, text: fmtP(pv.p) },
  ];
}

// ───────────────────────────── pułapka 1: mała próba ─────────────────────────────

interface SmallState {
  n: number;
  a: number[];
  b: number[];
  worlds: { done: number; hits: number } | null;
}

const smallDemo: Demo<SmallState> = {
  intro: `Prawdziwe generatory „tygodnia danych”: rozkłady naprawdę się różnią (odległość ${fmtFixed(TRUE_GAP.d, 3)}). Wybierz liczbę sesji w każdym buildzie i puść ${fmtInt(WORLDS)} nowych światów (wynik może różnić się o punkt procentowy czy dwa od liczb w treści — to inne losowanie).`,
  params: [{ id: 'n', label: 'sesji w każdym buildzie', kind: 'slider', default: POWER_SIZES[0], values: POWER_SIZES, format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const n = Number(env.params.n);
    const d = weekData(env.rng(11), n, n);
    return { n, a: d.b14, b: d.b15, worlds: null };
  },
  view: (s) => ({ camera: CAM, actors: ecdfChart(s.a, s.b, { band: BAND, id: 'p1', budget: 0 }), caption: 'Jeden świat z prawdziwą różnicą rozkładów.' }),
  readouts: (s) => {
    const out = ksReadouts(s.a, s.b);
    if (s.worlds) out.push({ label: `wykryte różnice (${fmtInt(s.worlds.done)} światów)`, text: fmtPct(s.worlds.hits / Math.max(1, s.worlds.done), 1), value: s.worlds.hits / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(12);
        const crit = critical(s.n, s.n).d;
        let w = { done: 0, hits: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = weekData(rng, s.n, s.n);
          w = { done: w.done + 1, hits: w.hits + (ksScan(d.b14, d.b15).d >= crit - 1e-12 ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const POWER_DEFAULT = powerFor(1, () => makeEnv(1, {}).rng(STREAM_POWER));
const powerAt = (n: number): number => POWER_DEFAULT[POWER_SIZES.indexOf(n)];
const SMALL = POWER_SIZES[0];

// ───────────────────────────── pułapka 2: remisy ─────────────────────────────

interface TieState {
  ties: boolean;
  a: number[];
  b: number[];
}

const tieDemo: Demo<TieState> = {
  intro: `Dane lekcji (${fmtInt(lessonData().b14.length)} + ${fmtInt(lessonData().b15.length)} sesji). Zapis w całych ms daje wiele remisów; po wyłączeniu każda sesja dostaje losowy ułamek ms i remisy znikają.`,
  params: [{ id: 'remisy', label: 'zapis w całych ms (remisy)', kind: 'toggle', default: true }],
  init: (env) => {
    const d = lessonData();
    if (env.params.remisy !== false) return { ties: true, a: d.b14, b: d.b15 };
    const rng = env.rng(13);
    const jitter = (xs: number[]): number[] => xs.map((x) => x + rng.float() - 0.5);
    return { ties: false, a: jitter(d.b14), b: jitter(d.b15) };
  },
  view: (s) => ({ camera: CAM, actors: ecdfChart(s.a, s.b, { band: BAND, id: 'p2', budget: 0 }), caption: s.ties ? 'Dane lekcji w całych ms: wiele schodków skacze o kilka sesji naraz.' : 'Te same sesje z losowymi ułamkami ms: każdy schodek o jedną sesję.' }),
  readouts: (s) => {
    const sc = ksScan(s.a, s.b);
    const checks = tieChecks(s.a, s.b);
    return [
      { label: 'D', text: fmtFixed(sc.d, 2), value: sc.d, tag: 'wynik', strong: true },
      { label: 'p wzorem dla danych ciągłych (scipy exact)', text: fmtP(pValueOf(sc.m, sc.n, sc.gap).p), strong: true },
      { label: 'p ze wszystkich podziałów (jak tasowanie)', text: fmtP(pValueOf(sc.m, sc.n, sc.gap, checks).p), strong: true },
    ];
  },
};

const TIE_DATA = lessonData();
const TIE_SCAN = ksScan(TIE_DATA.b14, TIE_DATA.b15);
const P_FORMULA = pValueOf(TIE_SCAN.m, TIE_SCAN.n, TIE_SCAN.gap).p;
const P_TIED = pValueOf(TIE_SCAN.m, TIE_SCAN.n, TIE_SCAN.gap, tieChecks(TIE_DATA.b14, TIE_DATA.b15)).p;

// ───────────────────────────── pułapka 3: klatki zamiast sesji ─────────────────────────────

interface FrameState {
  k: number;
  a: number[];
  b: number[];
  worlds: { done: number; alarms: number } | null;
}

const frameDemo: Demo<FrameState> = {
  intro: `Świat bez różnicy buildów: ${fmtInt(FRAME_SESSIONS)} + ${fmtInt(FRAME_SESSIONS)} sesji, każda ma własny poziom, klatki krążą wokół niego. Test liczy wszystkie klatki jak niezależne sesje. Ustaw liczbę klatek na sesję i puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'k', label: 'klatek na sesję', kind: 'slider', default: FRAME_VALUES[0], values: FRAME_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const k = Number(env.params.k);
    return { k, ...frameSample(env.rng(14), k), worlds: null };
  },
  view: (s) => ({ camera: CAM, actors: ecdfChart(s.a, s.b, { band: BAND, id: 'p3', budget: 0, names: ['grupa A', 'grupa B'], axisTitle: s.k > 1 ? 'czas klatki (ms)' : 'czas klatki sesji (ms)', yTitle: s.k > 1 ? 'odsetek klatek ≤ x' : 'odsetek sesji ≤ x' }), caption: 'Ten sam rozkład w obu grupach — każda różnica to przypadek.' }),
  readouts: (s) => {
    const out = ksReadouts(s.a, s.b);
    if (s.worlds) out.push({ label: `fałszywe alarmy (${fmtInt(s.worlds.done)} światów)`, text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(15);
        const crit = critical(FRAME_SESSIONS * s.k, FRAME_SESSIONS * s.k).d;
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = frameSample(rng, s.k);
          w = { done: w.done + 1, alarms: w.alarms + (ksScan(d.a, d.b).d >= crit - 1e-12 ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const MAX_FRAMES = FRAME_SESSIONS * Math.max(...FRAME_VALUES);

export const traps: Trap[] = [
  {
    id: '8.B8-t1',
    title: 'KS nieistotny, więc rozkłady są takie same',
    claim: 'Test porównuje całe rozkłady, więc skoro nic nie wykrył, rozkłady są takie same.',
    body: `Kusi, bo test „od całych rozkładów” wydaje się najczulszy. Ale przy ${fmtInt(SMALL)} + ${fmtInt(SMALL)} sesjach sam przypadek rozsuwa schodki daleko: granica ${fmtPct(ALPHA)} to D = ${fmtFixed(critical(SMALL, SMALL).d, 2)}, a prawdziwa odległość generatorów (build ${BUILDS[0]} i build ${BUILDS[1]}) to tylko ${fmtFixed(TRUE_GAP.d, 3)}. W ${fmtInt(WORLDS)} symulowanych światach test wykrywa tę różnicę w ${fmtPct(powerAt(SMALL))} przy ${fmtInt(SMALL)} + ${fmtInt(SMALL)} sesjach i w ${fmtPct(powerAt(WEEK_N))} przy ${fmtInt(WEEK_N)} + ${fmtInt(WEEK_N)} — to [[moc testu]] (zob. 7.3).`,
    watch: `Puść światy przy ${fmtInt(SMALL)} sesjach, potem przy ${fmtInt(WEEK_N)}: odsetek wykrytych różnic rośnie, choć generatory są te same.`,
    demo: smallDemo,
    fix: { lessonId: '7.12', text: 'Brak dowodu różnicy to nie dowód braku różnicy.' },
  },
  {
    id: '8.B8-t2',
    title: 'Remisy nie przeszkadzają — scipy policzy p',
    claim: 'Funkcja ks_2samp nie protestuje przy remisach, więc jej wartość p jest dobra.',
    body: `Kusi, bo funkcja nie zgłasza błędu. Ale wzór dokładny zakłada dane bez remisów. Przy zapisie w całych ms schodki skaczą o kilka sesji naraz, część odstępów nie może się pojawić, a wzór liczy je tak, jakby mogły — jest zbyt ostrożny. Na danych lekcji wzór daje p = ${fmtP(P_FORMULA)}, a wszystkie podziały z remisami (to, co daje tasowanie etykiet) — p = ${fmtP(P_TIED)}.`,
    watch: 'Wyłącz „zapis w całych ms”: remisy znikają i oba p prawie się zrównują.',
    demo: tieDemo,
    fix: { lessonId: '8.B1', text: 'Tasowanie etykiet zawsze pasuje do danych, także z remisami.' },
  },
  {
    id: '8.B8-t3',
    title: 'Wszystkie klatki to mocniejszy test',
    claim: `${fmtInt(MAX_FRAMES)} klatek to więcej danych niż ${fmtInt(FRAME_SESSIONS)} sesji, więc test na klatkach jest mocniejszy.`,
    body: `Kusi, bo więcej wartości zwykle znaczy pewniejszy wynik. Ale klatki jednej sesji są do siebie podobne: niosą tę samą „niespodziankę” poziomu sesji. Test liczy je jak niezależne sesje, więc granica dla D wychodzi za niska i test alarmuje w świecie bez żadnej różnicy buildów — tym częściej, im więcej klatek na sesję ([[pseudoreplikacja]]).`,
    watch: `Puść światy przy ${fmtInt(FRAME_VALUES[0])} klatce na sesję, potem przy ${fmtInt(FRAME_VALUES[3])} i ${fmtInt(FRAME_VALUES[4])}: porównaj odsetek fałszywych alarmów z ${fmtPct(ALPHA)}.`,
    demo: frameDemo,
    fix: { lessonId: '0.3', text: 'Jednostka analizy: najpierw jedna wartość na sesję (albo tasowanie całych sesji).' },
  },
];
