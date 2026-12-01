/**
 * Lekcja 8.D2 — pułapki: (1) „najpierw sprawdzę równość rozrzutów, potem wybiorę test”,
 * (2) „Welch naprawia wszystkie założenia”. Oba pokazy: jeden świat bez efektu na torach u góry, odsetki alarmów z wielu
 * światów (akcja) na słupkach u dołu. Liczby ze światów liczy akcja — treść pułapek nie wpisuje ich na sztywno.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import { leveneTest, oneWayAnova, welchAnova } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, BUILDS, SDS, SIZES, TAIL_SIGMA, TRAP1_SD_BETA, addAlarms, alarmsOf, emptyRates, fillWorld, mainCfg, makeScratch, shapedNoise, share, type Rates, type WorldCfg } from './model';
import { rateBars, trackScene, type RateRow } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const STREAM_WORLD = 11;
const STREAM_WORLDS = 12;
const CAM = flatCamera(22, 12, [0, 0, 0]);
const TRACKS = { x0: -10, x1: 10, y0: 0.9, y1: 6.1 };
const BARS = { x0: -10, x1: 10, y0: -6.0, y1: -0.9 };

interface TrapState {
  cfg: WorldCfg;
  groups: number[][];
  worlds: Rates | null;
}

const oneWorld = (cfg: WorldCfg, rng: Rng): number[][] => cfg.n.map((n, j) => Array.from({ length: n }, () => cfg.mean[j] + cfg.sd[j] * shapedNoise(rng.normal(), cfg.sigma)));

function* runWorlds(st: TrapState, rng: Rng): Generator<TrapState, TrapState> {
  const scratch = makeScratch(st.cfg.n);
  let r = emptyRates();
  for (let i = 0; i < WORLDS; i++) {
    fillWorld(scratch, st.cfg, rng);
    r = addAlarms(r, alarmsOf(scratch));
    if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: r };
  }
  return { ...st, worlds: r };
}

function viewOf(st: TrapState, rows: RateRow[], head: string, id: string): SceneSpec {
  const w = st.worlds;
  return {
    camera: CAM,
    actors: [
      ...trackScene(st.groups, { id, band: TRACKS, noise: 'none', marks: 0, weights: 0, center: 0, dist: 0 }),
      ...rateBars({ id: `${id}-swiaty`, band: BARS, rows, max: 40, ref: ALPHA * 100, nameW: 4.6, opacity: w ? 1 : 0, axisTitle: `odsetek światów z p poniżej ${fmtPct(ALPHA, 0)}${w ? ` — ${fmtInt(w.worlds)} światów` : ''}` }),
      { kind: 'labels', id: `${id}-head`, items: [{ key: 'head', pos: [BARS.x0, BARS.y1 + 0.35, 0], text: head, style: 'muted', anchor: 'left' }] },
    ],
    caption: `Jeden świat bez efektu u góry; odsetki alarmów z wielu światów u dołu (przerywana kreska: nominalne ${fmtPct(ALPHA, 0)}).`,
  };
}

const layout = (cfg: WorldCfg): string => `${cfg.n.map((n) => fmtInt(n)).join(' + ')} sesji, odchylenia ${cfg.sd.map((s) => fmtNum(s, 1)).join(' / ')} ms, bez efektu`;
const pct = (w: Rates | null, count: (r: Rates) => number): number => (w ? share(count(w), w.worlds) : 0);

// ───────────────────────────── pułapka 1: najpierw test rozrzutów ─────────────────────────────

const procedureDemo: Demo<TrapState> = {
  intro: `Świat bez efektu: ${BUILDS.map((b) => `build ${b}`).join(', ')} mają tę samą prawdziwą średnią, ale różne rozrzuty i liczebności (${fmtInt(SIZES[0])} + ${fmtInt(SIZES[1])} + ${fmtInt(SIZES[2])} sesji). Ustaw odchylenie bety (domyślnie ${fmtNum(TRAP1_SD_BETA, 1)} ms) i puść ${fmtInt(WORLDS)} światów: w każdym liczymy zwykłą analizę wariancji, Welcha i procedurę dwuetapową: najpierw test Levene’a, a gdy wykryje różnicę rozrzutów — Welch, w przeciwnym razie zwykła analiza.`,
  params: [{ id: 'sdBeta', label: 'odchylenie bety (ms)', kind: 'slider', default: TRAP1_SD_BETA, values: [1.5, 2, 3, 4, 6], format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const cfg = mainCfg(Number(env.params.sdBeta));
    return { cfg, groups: oneWorld(cfg, env.rng(STREAM_WORLD)), worlds: null };
  },
  view: (st) =>
    viewOf(
      st,
      [
        { name: 'zwykła', rate: pct(st.worlds, (r) => r.ordinary), color: 'neutral' },
        { name: 'dwuetapowa', rate: pct(st.worlds, (r) => r.twoStage), color: 'accent' },
        { name: 'zawsze Welch', rate: pct(st.worlds, (r) => r.welch), color: 'orange' },
      ],
      layout(st.cfg),
      'pul1',
    ),
  readouts: (st) => {
    const g = st.groups;
    const out: Readout[] = [
      { label: 'p zwykłej (ten świat)', text: fmtP(oneWayAnova(g).pValue) },
      { label: 'p Welcha (ten świat)', text: fmtP(welchAnova(g).pValue) },
      { label: 'p testu Levene’a (ten świat)', text: fmtP(leveneTest(g, 'mean').pValue) },
    ];
    const w = st.worlds;
    if (w) {
      out.push(
        { label: 'fałszywe alarmy zwykłej', text: fmtPct(share(w.ordinary, w.worlds), 1), value: share(w.ordinary, w.worlds) },
        { label: 'fałszywe alarmy procedury dwuetapowej', text: fmtPct(share(w.twoStage, w.worlds), 1), value: share(w.twoStage, w.worlds), strong: true },
        { label: 'fałszywe alarmy zawsze Welcha', text: fmtPct(share(w.welch, w.worlds), 1), value: share(w.welch, w.worlds), strong: true },
        { label: 'test Levene’a wykrył różnicę rozrzutów', text: fmtPct(share(w.levene, w.worlds), 0), value: share(w.levene, w.worlds) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: (st, env) => runWorlds(st, env.rng(STREAM_WORLDS)),
      progress: (st) => (st.worlds ? st.worlds.worlds / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: Welch nie naprawia długiego ogona ─────────────────────────────

const tailDemo: Demo<TrapState> = {
  intro: `Świat bez efektu, układ z lekcji (${layout(mainCfg(SDS[2]))}), ale czasy mogą mieć długi prawy ogon, jak czasy ładowania. Suwak ustawia siłę ogona (0 to dzwon; domyślnie ${fmtNum(TAIL_SIGMA, 1)}). Puść ${fmtInt(WORLDS)} światów, potem ustaw 0 i puść jeszcze raz.`,
  params: [{ id: 'ogon', label: 'długi ogon (0 = dzwon)', kind: 'slider', default: TAIL_SIGMA, min: 0, max: 1.2, step: 0.2, format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const cfg = mainCfg(SDS[2], Number(env.params.ogon));
    return { cfg, groups: oneWorld(cfg, env.rng(STREAM_WORLD)), worlds: null };
  },
  view: (st) =>
    viewOf(
      st,
      [
        { name: 'zwykła', rate: pct(st.worlds, (r) => r.ordinary), color: 'neutral' },
        { name: 'Welch', rate: pct(st.worlds, (r) => r.welch), color: 'orange' },
      ],
      `${layout(st.cfg)}; długi ogon ${fmtFixed(st.cfg.sigma, 1)}`,
      'pul2',
    ),
  readouts: (st) => {
    const out: Readout[] = [
      { label: 'p zwykłej (ten świat)', text: fmtP(oneWayAnova(st.groups).pValue) },
      { label: 'p Welcha (ten świat)', text: fmtP(welchAnova(st.groups).pValue) },
    ];
    const w = st.worlds;
    if (w) {
      out.push(
        { label: 'fałszywe alarmy zwykłej', text: fmtPct(share(w.ordinary, w.worlds), 1), value: share(w.ordinary, w.worlds) },
        { label: 'fałszywe alarmy Welcha', text: fmtPct(share(w.welch, w.worlds), 1), value: share(w.welch, w.worlds), strong: true },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: (st, env) => runWorlds(st, env.rng(STREAM_WORLDS)),
      progress: (st) => (st.worlds ? st.worlds.worlds / WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.D2-t1',
    title: 'Najpierw sprawdzę równość rozrzutów',
    claim: '„Test Levene’a wyszedł nieistotny, więc rozrzuty są równe i wolno mi użyć zwykłej analizy wariancji.”',
    body: `Kusi, bo tak wygląda w wielu podręcznikach i kreatorach. Błąd: test rozrzutów (zob. 8.B14) ma przy małej grupie małą moc, a nieistotny wynik nie dowodzi równości (zob. 7.12). Do tego decyzja „który test” zależy od tych samych danych, więc dwustopniowa procedura sama psuje rzeczywisty odsetek fałszywych alarmów (zob. 7.11). Puść światy: przy ustawieniu domyślnym procedura dwuetapowa alarmuje wyraźnie częściej niż nominalne ${fmtPct(ALPHA, 0)}, a „zawsze Welch” trzyma się blisko ${fmtPct(ALPHA, 0)} bez żadnej bramki.`,
    watch: `Puść światy przy odchyleniu bety ${fmtNum(TRAP1_SD_BETA, 1)} ms i porównaj trzy słupki oraz odsetek światów, w których test Levene’a wykrył różnicę rozrzutów.`,
    demo: procedureDemo,
    fix: { lessonId: '8.B4', text: 'Dlaczego Welch jest domyślnym wyborem i bez wstępnego testu rozrzutów.' },
  },
  {
    id: '8.D2-t2',
    title: 'Welch naprawia wszystkie założenia',
    claim: '„Skoro Welch nie wymaga równych rozrzutów, mogę go używać zawsze, bez patrzenia na dane.”',
    body: `Welch zdejmuje jedno założenie, nie wszystkie. Nadal potrzebuje niezależnych sesji i średnich bliskich dzwonu. Mała grupa z długim prawym ogonem (czasy ładowania, przycięcia) zwykle nie łapie żadnej bardzo długiej sesji, więc jej rozrzut jest niedoszacowany, a gdy taka sesja się trafi, średnia skacze. Szum liczony z kilku sesji zawodzi i test alarmuje za często. Puść światy przy długim ogonie: odsetek alarmów Welcha odpływa od ${fmtPct(ALPHA, 0)}, choć wciąż jest niższy niż zwykłej analizy. Takie dane trzeba liczyć na rangach albo z miarą dobraną do pytania.`,
    watch: 'Puść światy przy ogonie z suwaka (domyślnie), potem ustaw 0 (dzwon) i puść jeszcze raz.',
    demo: tailDemo,
    fix: { lessonId: '8.D3', text: 'Kruskal–Wallis: analiza wariancji na rangach, gdy dane mają długi ogon.' },
  },
];
