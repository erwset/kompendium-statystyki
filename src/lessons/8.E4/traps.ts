/**
 * Lekcja 8.E4 — pułapki: (1) „Shapiro–Wilk p < 0,05, więc test t zakazany”, (2) „KS z dopasowaną średnią to też test normalności”.
 * Pokaz 1: suwak liczby sesji przy skośności jak zestaw B (odrzucenia Shapiro–Wilka kontra fałszywe alarmy testu t).
 * Pokaz 2: histogramy D z dzwonu (krzywa z góry i dopasowana) oraz akcja „1 000 prób” na danych naprawdę normalnych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Readout, Trap } from '../../engine/types';
import { ksOneSample } from '../../stats/htest';
import {
  A_LILLIEFORS_P, A_SESSIONS, BASE_MS, LOG_SD_B, N_A, N_VALUES, OFFLINE_SW, OFFLINE_T, STREAM_TRAP1, STREAM_TRAP2_TRIALS, T_WORLDS, SW_WORLDS, WORLD_N,
  drawSessions, ksCritical, lilliefors, lillieforsOfData, lillieforsWorld, normalCurve, setStats, skewWorlds, trialOf, type SetStats,
} from './model';
import { fmtPSci, middleActors, qqActors, type View } from './scene';

const AREA = SCENE_AREA.pulapki;
const VIEW_W = 20;
const VIEW_H = (VIEW_W * AREA.H) / AREA.W;
const CAM = flatCamera(VIEW_W, VIEW_H);
const pctList = (xs: number[], digits: number): string => `${xs.map((v) => fmtNum(v * 100, digits)).join(' / ')}%`;
const CHUNK = 50;
const TRIALS = 1000;

// ───────────────────────────── pułapka 1: p < 0,05 i „zakaz” testu t ─────────────────────────────

interface BigState {
  n: number;
  xs: number[];
  stats: SetStats;
  sw: number;
  t: number;
}

const PANEL_X0 = 3.6;
const PANEL_LEN = 3.8;
const ROW_SW = 2.6;
const ROW_T = -0.8;
const THRESHOLD = 0.05;

function barActors(sw: number, t: number): ActorSpec[] {
  const len = (r: number): number => Math.max(r * PANEL_LEN, 0.001);
  const xs = PANEL_X0 + THRESHOLD * PANEL_LEN;
  return [
    {
      kind: 'blocks',
      id: 'slupki',
      shape: 'box',
      items: [
        { key: 'sw', pos: [PANEL_X0 + len(sw) / 2, ROW_SW, 0], size: [len(sw), 1, 0.1], color: 'orange' },
        { key: 't', pos: [PANEL_X0 + len(t) / 2, ROW_T, 0], size: [len(t), 1, 0.1], color: 'blue' },
      ],
    },
    { kind: 'lines', id: 'prog', series: [{ key: 'p5', points: [[xs, ROW_T - 0.9, 0.1], [xs, ROW_SW + 0.9, 0.1]], color: 'ink', width: 2, dashed: true }] },
    {
      kind: 'labels',
      id: 'podpisy-slupkow',
      items: [
        { key: 'n-sw', pos: [PANEL_X0, ROW_SW + 1.2, 0], text: 'odrzucenia Shapiro–Wilka', style: 'muted', color: 'orange', anchor: 'left', keepLit: true },
        { key: 'v-sw', pos: [PANEL_X0 + len(sw) + 0.2, ROW_SW, 0], text: fmtPct(sw, 1), style: 'value', color: 'orange', anchor: 'left' },
        { key: 'n-t', pos: [PANEL_X0, ROW_T + 1.2, 0], text: 'fałszywe alarmy testu t', style: 'muted', color: 'blue', anchor: 'left', keepLit: true },
        { key: 'v-t', pos: [PANEL_X0 + len(t) + 0.2, ROW_T, 0], text: fmtPct(t, 1), style: 'value', color: 'blue', anchor: 'left' },
        { key: 'prog', pos: [xs, ROW_T - 1.4, 0], text: `${fmtPct(THRESHOLD)} (umowny próg)`, style: 'muted', anchor: 'left' },
      ],
    },
  ];
}

const bigDemo: Demo<BigState> = {
  intro: `Czas klatki sesji to ${fmtFixed(BASE_MS, 1)} ms razy losowy mnożnik o rozrzucie ${fmtPct(LOG_SD_B)} (jak zestaw B, lekko prawoskośny). Suwak zmienia liczbę sesji; paski pokazują, jak często w takich zestawach odrzuca Shapiro–Wilk (${fmtInt(SW_WORLDS)} zestawów na ustawienie) i jak często test t dla prawdziwej średniej daje fałszywy alarm (${fmtInt(T_WORLDS)} zestawów). Wykres po lewej to jeden zestaw o wybranej liczbie sesji.`,
  params: [{ id: 'n', label: 'liczba sesji', kind: 'slider', default: N_VALUES[0], values: N_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const n = N_VALUES.includes(Number(env.params.n)) ? Number(env.params.n) : N_VALUES[0];
    const worlds = skewWorlds(env.seed, (k) => env.rng(k));
    const j = N_VALUES.indexOf(n);
    const xs = drawSessions(env.rng(STREAM_TRAP1), n, BASE_MS, LOG_SD_B);
    return { n, xs, stats: setStats(xs), sw: worlds.sw[j], t: worlds.t[j] };
  },
  view: (s) => {
    const sorted = Float64Array.from(s.xs).sort();
    const lo = Math.floor(sorted[0]) - 1;
    const hi = Math.ceil(sorted[sorted.length - 1]) + 1;
    return {
      camera: CAM,
      actors: [
        ...qqActors({ id: 'qq', sorted, rect: { x0: -6.8, x1: 1.0, y0: -4.9, y1: 5 }, zDom: s.n >= 1000 ? [-4, 4] : [-3, 3], yDom: [lo, hi], titleX: 'miejsce w idealnym dzwonie', titleY: 'czas klatki (ms)', tickCount: 3 }),
        ...barActors(s.sw, s.t),
      ],
      caption: `Lewy wykres: jeden zestaw. Paski: odsetek odrzuceń Shapiro–Wilka i fałszywych alarmów testu t w ${fmtInt(SW_WORLDS)} i ${fmtInt(T_WORLDS)} zestawach po tyle sesji.`,
    };
  },
  readouts: (s): Readout[] => [
    { label: 'odrzucenia Shapiro–Wilka', text: fmtPct(s.sw, 1), value: s.sw, strong: true },
    { label: 'fałszywe alarmy testu t', text: fmtPct(s.t, 1), value: s.t, strong: true },
    { label: 'W tego zestawu', text: fmtFixed(s.stats.W, 3), value: s.stats.W },
    { label: 'wartość p tego zestawu', text: fmtPSci(s.stats.p), value: s.stats.p },
    { label: 'skośność tego zestawu', text: fmtFixed(s.stats.skew, 2), value: s.stats.skew },
  ],
};

// ───────────────────────────── pułapka 2: zwykłe KS z dopasowaniem ─────────────────────────────

interface FitState {
  done: number;
  counts: { sw: number; lill: number; ksFit: number } | null;
}

const BAND = { x0: -9, x1: 9, y0: -6.1, y1: 6 };
const HIST_VIEW: View = { dataVis: 0, qq: 0, ref: 0, r2: 0, qqOut: 0, stVis: 0, dSeg: 1, dVis: 1, dCount: WORLD_N, cmp: 0, showB: false };
const DATA_A = { a: [...A_SESSIONS], b: [...A_SESSIONS] };
const SD_NORMAL = BASE_MS * LOG_SD_B;
const STATS_A = setStats(A_SESSIONS);
/** p zwykłego KS z krzywą dopasowaną do tych samych danych (za łagodne). */
const KS_P_A = ksOneSample(A_SESSIONS, (x) => normalCurve(x, STATS_A.mean, STATS_A.sd)).pValue;

const fitDemo: Demo<FitState> = {
  intro: `Dwa histogramy: D z ${fmtInt(WORLD_N)} zestawów po ${fmtInt(N_A)} sesji z dzwonu, raz z krzywą ustaloną z góry (kontur), raz z krzywą dopasowaną do każdego zestawu (niebieskie słupki). Kliknij „${fmtInt(TRIALS)} prób”: dane są wtedy naprawdę normalne (średnia ${fmtFixed(BASE_MS, 1)} ms, odchylenie ${fmtFixed(SD_NORMAL, 2)} ms), więc dobry test odrzuci w ok. ${fmtPct(0.05)} prób.`,
  params: [],
  init: () => ({ done: 0, counts: null }),
  view: () => {
    const w = lillieforsWorld(N_A);
    const l = lilliefors(A_SESSIONS);
    return {
      camera: CAM,
      actors: middleActors(DATA_A, HIST_VIEW, BAND),
      caption: `Niebieskie słupki: D z krzywą dopasowaną do każdego zestawu; kontur: D z krzywą z góry. Linia ciągła: nasze D = ${fmtFixed(l.D, 3)}; przerywane: granice ${fmtPct(0.05)}, ${fmtFixed(w.crit, 3)} (z dopasowaniem) i ${fmtFixed(ksCritical(N_A), 3)} (z góry).`,
    };
  },
  readouts: (s): Readout[] => {
    const l = lilliefors(A_SESSIONS);
    const pLill = lillieforsOfData(A_SESSIONS).p;
    const out: Readout[] = [
      { label: 'D zestawu A', text: fmtFixed(l.D, 3), value: l.D },
      { label: 'p ze zwykłej tablicy KS (za łagodne)', text: fmtFixed(KS_P_A, 2), value: KS_P_A },
      { label: 'p z symulacji z dopasowaniem (Lilliefors)', text: fmtFixed(pLill, 2), value: pLill, strong: true },
    ];
    if (s.counts) {
      const t = Math.max(1, s.done);
      out.push(
        { label: `odrzucenia Lillieforsa w ${fmtInt(s.done)} próbach`, text: fmtPct(s.counts.lill / t, 1), value: s.counts.lill / t, strong: true },
        { label: 'odrzucenia zwykłego KS z dopasowaniem', text: fmtPct(s.counts.ksFit / t, 1), value: s.counts.ksFit / t, strong: true },
        { label: 'odrzucenia Shapiro–Wilka', text: fmtPct(s.counts.sw / t, 1), value: s.counts.sw / t },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'proby',
      label: `${fmtInt(TRIALS)} prób`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_TRAP2_TRIALS);
        let c = { sw: 0, lill: 0, ksFit: 0 };
        for (let i = 0; i < TRIALS; i++) {
          const xs = Array.from({ length: N_A }, () => BASE_MS + SD_NORMAL * rng.normal());
          const r = trialOf(xs, BASE_MS);
          c = { sw: c.sw + (r.sw ? 1 : 0), lill: c.lill + (r.lill ? 1 : 0), ksFit: c.ksFit + (r.ksFit ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRIALS) yield { ...st, done: i + 1, counts: c };
        }
        return { ...st, done: TRIALS, counts: c };
      },
      progress: (st) => st.done / TRIALS,
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.E4-t1',
    title: 'p < 0,05 w Shapiro–Wilku, więc test t jest zakazany',
    claim: 'Dane nie przeszły testu normalności, więc wolno używać tylko testów nieparametrycznych.',
    body: `Test t potrzebuje w przybliżeniu normalnego rozkładu **średniej**, nie danych. Przy kilkudziesięciu i więcej sesjach umiarkowana skośność mu nie szkodzi ([[centralne twierdzenie graniczne]], lekcja 6.3), a test normalności przy dużej próbie odrzuca nawet odchylenia nieszkodliwe. W zestawach o kształcie jak zestaw B Shapiro–Wilk odrzuca w ok. ${pctList(OFFLINE_SW, 0)} prób po ${N_VALUES.map((n) => fmtInt(n)).join(' / ')} sesji, a fałszywe alarmy testu t dla średniej wynoszą ok. ${pctList(OFFLINE_T, 1)} (przy nominalnych ${fmtPct(0.05)}; dokładniejsze liczenie offline). Kształt się nie zmienia, zmienia się tylko to, jak dobrze test go widzi. Przy bardzo ciężkim ogonie i małej próbie test t bywa zawodny, ale wtedy mówi o tym wykres i skośność, nie p (zob. 7.14).`,
    watch: `Przesuwaj suwak „liczba sesji” od ${fmtInt(N_VALUES[0])} do ${fmtInt(N_VALUES[N_VALUES.length - 1])}: pomarańczowy pasek (odrzucenia Shapiro–Wilka) rośnie do 100%, a niebieski (fałszywe alarmy testu t) zostaje blisko ${fmtPct(0.05)}.`,
    demo: bigDemo,
    fix: { lessonId: '7.11', text: 'Założenia i ich sprawdzanie' },
  },
  {
    id: '8.E4-t2',
    title: 'KS z dopasowaną średnią to też test normalności',
    claim: 'Wstawię średnią i odchylenie z danych do KS i mam wynik testu normalności.',
    body: `Zwykła tablica KS zakłada krzywą ustaloną z góry. Gdy średnią i odchylenie bierzemy z tych samych danych, krzywa przylega do schodków, D wychodzi za małe, a p za duże: dla zestawu A ${fmtFixed(KS_P_A, 2)} zamiast ok. ${fmtFixed(A_LILLIEFORS_P, 2)}. Taki test prawie nigdy nie odrzuca, więc „nie odrzucono” nic nie znaczy. [[Test Lillieforsa]] liczy tę samą miarę D, ale granice bierze z symulacji z takim samym dopasowaniem (zob. 8.E2).`,
    watch: `Kliknij „${fmtInt(TRIALS)} prób”: dane są naprawdę normalne, więc test powinien odrzucać w ok. ${fmtPct(0.05)} prób. Lilliefors i Shapiro–Wilk odrzucają w ok. ${fmtPct(0.05)}, zwykły KS z dopasowaniem tylko w ułamku procenta.`,
    demo: fitDemo,
    fix: { lessonId: '8.E2', text: 'Test Kołmogorowa–Smirnowa dla jednej próby' },
  },
];
