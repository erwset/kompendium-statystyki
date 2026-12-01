/**
 * Lekcja 8.D5 — piaskownica: efekt buildu w każdej klasie osobno, liczba sesji w komórce, rozrzut, skala analizy
 * (ms albo logarytm = procenty), tryb dokładny albo nowe losowanie, widok kamery. Odczyty: średnie komórek, efekty
 * w klasach z przedziałami, efekt główny, reszty interakcji i tabela analizy wariancji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { BUILDS, EFFECTS, HW_NAMES, N_CELL, SD_CELL, STREAM_SANDBOX, analyse, domainOf, drawCells, floorAt, logCells, meansOf, pctEffect, type Analysis, type Cells } from './model';
import { POSE_FULL, VIEWS, flatSurface, pEq, type ViewName } from './scene';

const N_VALUES = [4, N_CELL, 16, 25, 50, 100, 200];
const MIN_MS = 1;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);

interface State {
  cells: Cells;
  clipped: number;
  /** Analiza w ms (do sceny i średnich) i w skali wybranej do testu. */
  ms: Analysis;
  an: Analysis;
  log: boolean;
  view: ViewName;
}

const effectParam = (id: string, name: string, def: number) => ({ id, label: `efekt buildu, sprzęt ${name} (ms)`, kind: 'slider' as const, default: def, min: -5, max: 2, step: 0.1, format: (v: number) => fmtSigned(v, 1) });

export const sandbox: Demo<State> = {
  intro: `Ustawienia domyślne są jak w krokach: efekty ${EFFECTS.map((e) => fmtNum(e, 0)).join(' / ')} ms, ${fmtInt(N_CELL)} sesji w komórce, rozrzut ${fmtFixed(SD_CELL, 1)} ms. W trybie dokładnym średnia i odchylenie każdej komórki są dokładnie takie jak na suwakach (pole „Ziarno” rozsypuje tylko klocki); włącz „nowe losowanie”, żeby zobaczyć zwykły szum próby. Wyrównaj trzy efekty: profile staną się równoległe. Zwiększaj liczbę sesji: te same różnice stają się „istotne”. Skala „logarytm” liczy analizę na logarytmach czasu, więc efekty są procentami. Na scenie pokazano najwyżej kilkanaście sesji z komórki, a analiza liczy wszystkie.`,
  params: [
    effectParam('efSlaby', HW_NAMES[0], EFFECTS[0]),
    effectParam('efSredni', HW_NAMES[1], EFFECTS[1]),
    effectParam('efMocny', HW_NAMES[2], EFFECTS[2]),
    { id: 'n', label: 'sesji w komórce', kind: 'slider', default: N_CELL, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'sd', label: 'rozrzut sesji w komórce (ms)', kind: 'slider', default: SD_CELL, min: 0.5, max: 4, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'log', label: 'skala analizy: logarytm (procenty)', kind: 'toggle', default: false },
    { id: 'losowo', label: 'nowe losowanie zamiast dokładnych średnich', kind: 'toggle', default: false },
    {
      id: 'widok', label: 'widok kamery', kind: 'choice', default: 'skos',
      options: [{ value: 'skos', label: 'skos' }, { value: 'bok', label: 'z boku (profile)' }, { value: 'przod', label: 'z przodu (schodki)' }],
    },
  ],
  init: (env: Env): State => {
    const p = env.params;
    const effects = [Number(p.efSlaby), Number(p.efSredni), Number(p.efMocny)];
    const raw = drawCells(env.rng(STREAM_SANDBOX), { means: meansOf(effects), n: Number(p.n), sd: Number(p.sd), exact: p.losowo !== true });
    const { cells, clipped } = floorAt(raw, MIN_MS);
    const log = p.log === true;
    const ms = analyse(cells);
    return { cells, clipped, ms, an: log ? analyse(logCells(cells)) : ms, log, view: (p.widok as ViewName) in VIEWS ? (p.widok as ViewName) : 'skos' };
  },
  view: (s) => {
    const summary = `interakcja: F = ${fmtFixed(s.an.F.inter, 2)}, ${pEq(s.an.p.inter)}`;
    return {
      camera: CAM,
      actors: flatSurface({ cells: s.cells, an: s.ms, pose: { ...VIEWS[s.view], ...POSE_FULL, summary }, domain: domainOf(s.cells), scale: s.log ? 'log' : 'linear', axisNote: s.log ? `oś logarytmiczna od ${fmtInt(domainOf(s.cells)[0])} ms` : undefined }, CAM, SCENE_AREA.piaskownica),
      caption: 'Słupek: średnia komórki; klocki: sesje (najwyżej kilkanaście z komórki); linie: profile buildów; szare linie: powierzchnia między profilami.',
    };
  },
  readouts: (s) => {
    const a = s.an;
    const d = s.log ? 4 : 2;
    const row = (b: number): string => s.ms.cell[b].map((v) => fmtFixed(v, 2)).join(' / ');
    const eff = (k: number): string => {
      if (!s.log) return `${fmtSigned(a.effect[k], 2)} ms (${fmtFixed(a.ci[k].lo, 2)} … ${fmtFixed(a.ci[k].hi, 2)})`;
      return `${fmtPct(pctEffect(a.effect[k]), 1)} (${fmtPct(pctEffect(a.ci[k].lo), 1)} … ${fmtPct(pctEffect(a.ci[k].hi), 1)})`;
    };
    const out: Readout[] = [
      { label: `średnie build ${BUILDS[0]} (${HW_NAMES.join(' / ')}), ms`, text: row(0) },
      { label: `średnie build ${BUILDS[1]} (${HW_NAMES.join(' / ')}), ms`, text: row(1) },
      ...HW_NAMES.map((name, k): Readout => ({ label: `efekt buildu, sprzęt ${name} (przedział)`, text: eff(k) })),
      { label: 'efekt główny buildu (średnia z trzech klas)', text: s.log ? fmtPct(pctEffect(a.main), 1) : `${fmtFixed(a.main, 2)} ms`, ...(s.log ? {} : { value: a.main }) },
      { label: `reszty interakcji, build ${BUILDS[0]} (${s.log ? 'logarytmy' : 'ms'})`, text: a.resid[0].map((v) => fmtSigned(v, d)).join(' / ') },
      { label: 'suma kwadratów: build / sprzęt / interakcja / wewnątrz', text: [a.ss.build, a.ss.hw, a.ss.inter, a.ss.within].map((v) => fmtFixed(v, d)).join(' / ') },
      { label: `stopnie swobody: interakcja, wewnątrz`, text: `${fmtInt(a.df.inter)}, ${fmtInt(a.df.within)}` },
      { label: 'build: F, p', text: `${fmtFixed(a.F.build, 2)}, ${fmtP(a.p.build)}` },
      { label: 'sprzęt: F, p', text: `${fmtFixed(a.F.hw, 2)}, ${fmtP(a.p.hw)}` },
      { label: 'interakcja czynników: F', text: fmtFixed(a.F.inter, 2), value: a.F.inter, strong: true },
      { label: 'interakcja czynników: wartość p', text: fmtP(a.p.inter), strong: true },
    ];
    if (s.clipped > 0) out.push({ label: 'sesje obcięte do 1 ms', text: fmtInt(s.clipped), value: s.clipped });
    return out;
  },
};
