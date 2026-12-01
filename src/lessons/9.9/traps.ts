/**
 * Pułapki 9.9: „model Poissona dał przedział — sprawa zamknięta” (nadmierna zmienność) oraz
 * „ln(przycięcia + 1) i zwykła regresja wyjdzie to samo” (zera i dowolna stała).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  BASE_OPTS, D_RATE_SIM, D_RATIO, RATE_RATIO, RATIO_HI, RATIO_LO, SIM_CHUNK, SIM_N, SIM_TOTAL, corrected, drawSessions, envRng, logOls,
  poissonFit, simulateFalseAlarms, twoGroup, type Sessions, type Sim, type SessionOpts,
} from './model';
import { CAM, CI_NARROW, FULL, LEVEL_PCT, ciPanel, mainScene, type CiRow } from './scene';

const ciText = (r: number, lo: number, hi: number): string => `${fmtFixed(r, D_RATIO)} (${fmtFixed(lo, D_RATIO)}–${fmtFixed(hi, D_RATIO)})`;

// ───────────── 1. nadmierna zmienność ─────────────

interface Trap1State { data: Sessions; o: SessionOpts; sim: Sim | null }
export const TRAP1_SPREAD = 1;
const trap1Opts = (spread: number): SessionOpts => ({ ...BASE_OPTS, ratio: 1, spread });

const overdispersionDemo: Demo<Trap1State> = {
  params: [
    { id: 'rozrzut', label: 'rozrzut mnożnika sesji', help: '0 = czysty Poisson', kind: 'slider', default: TRAP1_SPREAD, min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'poprawka', label: 'poprawka na rozproszenie', kind: 'toggle', default: false },
  ],
  init: (env) => { const o = trap1Opts(Number(env.params.rozrzut)); return { data: drawSessions(envRng(env), o), o, sim: null }; },
  view: (s, env) => {
    const g = twoGroup(s.data), fix = Boolean(env.params.poprawka), c = corrected(g);
    const rows: CiRow[] = [{ key: 'model', label: 'model Poissona', est: g.ratio, lo: g.lower, hi: g.upper, color: 'orange', text: ciText(g.ratio, g.lower, g.upper) }];
    if (fix) rows.push({ key: 'popr', label: 'z poprawką', est: g.ratio, lo: c.lower, hi: c.upper, color: 'orangeSoft', text: ciText(g.ratio, c.lower, c.upper) });
    return mainScene({
      lay: FULL, data: s.data, rays: { curves: [{ key: 'a', f: (x) => g.rate[0] * x, label: `tempo ${fmtFixed(g.rate[0], D_RATE_SIM)}` }, { key: 'b', f: (x) => g.rate[1] * x, label: `tempo ${fmtFixed(g.rate[1], D_RATE_SIM)}` }], p: 1 },
      panel: ciPanel(rows, { ...CI_NARROW, title: `iloraz temp (${LEVEL_PCT})` }),
      caption: 'Prawdziwy iloraz temp to 1: build niczego nie zmienia. Pasek, który nie obejmuje linii „bez zmian”, ogłasza różnicę.',
    });
  },
  readouts: (s, env) => {
    const g = twoGroup(s.data), fix = Boolean(env.params.poprawka), c = corrected(g);
    const lo = fix ? c.lower : g.lower, hi = fix ? c.upper : g.upper, covers = lo <= 1 && 1 <= hi;
    const out: Readout[] = [
      { label: 'wskaźnik rozproszenia wokół przewidywań modelu', text: fmtFixed(g.dispersion, 2), value: g.dispersion, strong: true },
      { label: `iloraz temp z modelu${fix ? ' (z poprawką)' : ''}, przedział ${LEVEL_PCT}`, text: ciText(g.ratio, lo, hi), value: g.ratio },
      { label: 'przedział obejmuje 1 (brak różnicy)?', text: covers ? 'tak' : 'nie, test ogłasza różnicę' },
    ];
    if (s.sim) out.push(
      { label: `fałszywe alarmy bez poprawki (${fmtInt(s.sim.done)} z ${fmtInt(SIM_TOTAL)} symulacji, po ${fmtInt(SIM_N)} sesji na build)`, text: fmtPct(s.sim.raw / s.sim.done, 1), value: s.sim.raw / s.sim.done, strong: true },
      { label: 'fałszywe alarmy z poprawką na rozproszenie', text: fmtPct(s.sim.corr / s.sim.done, 1), value: s.sim.corr / s.sim.done, strong: true },
    );
    return out;
  },
  actions: [{
    id: 'symulacje', label: `${fmtInt(SIM_TOTAL)} symulacji przy ilorazie 1`,
    *run(s, env) {
      let sim: Sim = { done: 0, raw: 0, corr: 0 };
      for (let k = 0; k < SIM_TOTAL; k += SIM_CHUNK) {
        const r = simulateFalseAlarms(env.seed, k, k + SIM_CHUNK, s.o);
        sim = { done: k + SIM_CHUNK, raw: sim.raw + r.raw, corr: sim.corr + r.corr };
        yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim ? s.sim.done / SIM_TOTAL : 0),
  }],
  intro: `Prawdziwy iloraz temp to 1, więc każde „znalezione” rozróżnienie buildów to fałszywy alarm. Ustaw „rozrzut mnożnika sesji” na 0, potem na ${fmtNum(TRAP1_SPREAD)}, i przy każdym naciśnij „${fmtInt(SIM_TOTAL)} symulacji przy ilorazie 1”. Potem włącz „poprawka na rozproszenie”.`,
};

// ───────────── 2. ln(przycięcia + k) ─────────────

export const TRAP2_N = 1000;
interface Trap2State { data: Sessions }
const trap2Opts: SessionOpts = { ...BASE_OPTS, n: TRAP2_N };

const logDemo: Demo<Trap2State> = {
  params: [{ id: 'k', label: 'stała k w ln(przycięcia + k)', kind: 'choice', default: '1', options: [{ value: '1', label: '1' }, { value: '0.1', label: '0,1' }] }],
  init: (env) => ({ data: drawSessions(envRng(env), trap2Opts) }),
  view: (s, env): SceneSpec => {
    const k = Number(env.params.k), p = poissonFit(s.data, true, false).ratios[1], l = logOls(s.data, k);
    const rows: CiRow[] = [
      { key: 'poisson', label: 'model Poissona', est: p.ratio, lo: p.lower, hi: p.upper, color: 'orange', text: ciText(p.ratio, p.lower, p.upper) },
      { key: 'ln', label: `ln(przycięcia + ${fmtNum(k, 1)}), zwykła regresja`, est: l.ratio, lo: l.lower, hi: l.upper, color: 'orangeSoft', text: ciText(l.ratio, l.lower, l.upper) },
    ];
    return {
      camera: CAM,
      actors: ciPanel(rows, { x0: -7, x1: 8, dom: [0.6, 1.1], ticks: [0.6, 0.7, 0.8, 0.9, 1, 1.1], yTop: 3.2, labelX: -10.5, titleX: 0, title: 'iloraz temp buildu: dwie metody', marks: [{ key: 'prawda', value: RATE_RATIO, label: 'prawda (tylko w symulacji)' }] }),
      caption: `Linia przerywana to prawdziwy iloraz temp; działa tylko w symulacji. Pasek obejmuje ${LEVEL_PCT} niepewności.`,
    };
  },
  readouts: (s, env) => {
    const k = Number(env.params.k), p = poissonFit(s.data, true, false).ratios[1], l = logOls(s.data, k), g = twoGroup(s.data);
    return [
      { label: 'iloraz temp z modelu Poissona', text: fmtFixed(p.ratio, D_RATIO), value: p.ratio, strong: true },
      { label: `iloraz z regresji na ln(przycięcia + ${fmtNum(k, 1)})`, text: fmtFixed(l.ratio, D_RATIO), value: l.ratio, strong: true },
      { label: 'prawdziwy iloraz temp (tylko w symulacji)', text: fmtFixed(RATE_RATIO, D_RATIO), value: RATE_RATIO },
      { label: 'sesje bez przycięcia', text: fmtPct(g.zeroShare, 0), value: g.zeroShare },
    ];
  },
  intro: 'Przełączaj stałą k między 1 a 0,1 i patrz, jak rusza się iloraz z regresji na logarytmie. Iloraz z modelu Poissona stoi w miejscu. To jedno losowanie: zmień ziarno (pole „Ziarno” pod sceną) i sprawdź, w którą stronę rusza się wynik.',
};

export const traps: Trap[] = [
  {
    id: '9.9-t1', title: 'Przedział z modelu Poissona jest uczciwy tylko wtedy, gdy przycięcia zachowują się jak w modelu Poissona',
    claim: `„Model Poissona dał przedział od ${fmtFixed(RATIO_LO, D_RATIO)} do ${fmtFixed(RATIO_HI, D_RATIO)}, więc sprawa zamknięta.”`,
    body: 'Kusi, bo przedział z modelu wygląda jak każdy inny i wynika ze wzoru. Ale model Poissona zakłada, że [[wariancja]] liczby przycięć równa się ich średniej ([[rozkład poissona]]). Gdy przycięcia chodzą seriami albo gracze i miejsca różnią się płynnością, rozrzut jest większy ([[nadmierna zmienność]]), a błąd standardowy i przedział są za wąskie. Wtedy test ogłasza różnicę buildów, której nie ma, znacznie częściej niż w 5% przypadków. Pomaga poprawka (błąd standardowy pomnożony przez pierwiastek ze [[wskaźnik rozproszenia|wskaźnika rozproszenia]]), model ujemny dwumianowy, błędy odporne albo bootstrap po graczach.',
    watch: `Ustaw „rozrzut mnożnika sesji” na 0, potem na ${fmtNum(TRAP1_SPREAD)}. Wskaźnik rozproszenia rośnie, a szerokość przedziału z modelu prawie się nie zmienia. Naciśnij „${fmtInt(SIM_TOTAL)} symulacji przy ilorazie 1” przy obu ustawieniach i porównaj fałszywe alarmy bez poprawki i z nią.`,
    demo: overdispersionDemo,
    fix: { lessonId: '9.11', text: 'Modele wielopoziomowe' },
  },
  {
    id: '9.9-t2', title: 'Logarytm z przycięć plus jeden to nie to samo co model Poissona',
    claim: '„Policzę ln(przycięcia + 1) i zwykłą regresję, wyjdzie to samo.”',
    body: `Kusi, bo logarytm zamienia mnożenie w dodawanie, a „+1” ratuje sesje bez przycięć, z których logarytmu nie da się policzyć. Ale „+1” jest dowolne: przy „+${fmtNum(0.1, 1)}” wynik się przesuwa, bo średnia logarytmów to nie logarytm średniej, a sesje z zerem ciągną wynik tym mocniej, im mniejsza stała. Model Poissona nie bierze logarytmu z danych, tylko ze średniej przewidywanej, więc zera nie sprawiają mu kłopotu, a wynik nie zależy od wybranej stałej.`,
    watch: 'Przełączaj stałą k między 1 a 0,1. Iloraz z regresji na logarytmie zmienia się wraz z k, a iloraz z modelu Poissona zwykle leży najbliżej prawdy (linia przerywana, tylko w symulacji).',
    demo: logDemo,
    fix: { lessonId: '3.20', text: 'Przekształcenia i zera' },
  },
];
