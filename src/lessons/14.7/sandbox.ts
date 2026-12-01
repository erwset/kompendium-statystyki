import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import {
  BAD_DAY, BAD_FACTOR, COHORT_SIZE, type Grid, MAX_AGE, TODAY, WEAK_COHORT, WEAK_FACTOR, WEEKEND_FACTOR,
  calendarDays, cellIndex, dayEffect, diagonalCells, drawGrid, makeWorld, rowEffect,
} from './model';
import { cellKey, indexChart, tableScene } from './scene';

const factor = (v: number): string => `× ${fmtNum(v, 2)}`;

/** Suwaki zaburzeń — wspólne dla piaskownicy i zadania-manipulacji. */
export const SHOCK_PARAMS: ParamDef[] = [
  { id: 'kohorta', label: 'Dzień startu słabszej kohorty', kind: 'slider', default: WEAK_COHORT, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
  { id: 'mnoznikKohorty', label: 'Mnożnik słabszej kohorty', kind: 'slider', default: WEAK_FACTOR, min: 0.3, max: 1.5, step: 0.05, format: factor },
  { id: 'dzien', label: 'Dzień kalendarza złego dnia', kind: 'slider', default: BAD_DAY, min: 2, max: 10, step: 1, format: (v) => fmtInt(v) },
  { id: 'mnoznikDnia', label: 'Mnożnik złego dnia', kind: 'slider', default: BAD_FACTOR, min: 0.2, max: 1.5, step: 0.05, format: factor },
];

export interface SandboxState { grid: Grid; weak: number; bad: number; cellsAsIndex: boolean }

const idx2 = (v: number): string => fmtFixed(v, 2);
const ret1 = (r: number): string => fmtFixed(r * 100, 1);

function sandboxScene(s: SandboxState) {
  const g = s.grid, w = g.world;
  const rows = Array.from({ length: w.cohorts }, (_, i) => [i + 1, rowEffect(g, i + 1)] as [number, number]).filter(([, v]) => Number.isFinite(v));
  const days = calendarDays(g).map((d) => [d, dayEffect(g, d)] as [number, number]);
  const xMax = Math.max(w.cohorts, ...days.map(([d]) => d));
  const top = Math.max(1.2, ...rows.map(([, v]) => v), ...days.map(([, v]) => v));
  const yMax = Math.ceil(top * 5) / 5;
  const visibleRow = Math.min(MAX_AGE, w.today - s.weak);
  return tableScene({
    grid: g, mode: s.cellsAsIndex ? 'index' : 'retention', retText: ret1, idxText: idx2,
    orange: new Set(diagonalCells(g, s.bad).map((x) => cellKey(x.cohort, x.age))),
    frame: visibleRow >= 0 ? { c0: s.weak, c1: s.weak, d0: 0, d1: visibleRow } : null,
    chart: indexChart(rows, days, xMax, yMax),
    caption: `${visibleRow >= 0 ? `Ramka: kohorta ${s.weak} (jej mnożnik).` : `Kohorty ${s.weak} jeszcze nie widać.`} Pomarańczowe: komórki dnia kalendarza ${s.bad}. Aktywni losowani w każdej komórce.`,
  });
}

const range = (xs: number[]): string => (xs.length === 0 ? '—' : `od ${idx2(Math.min(...xs))} do ${idx2(Math.max(...xs))}`);
const valueReadout = (label: string, v: number, strong = false): Readout =>
  (Number.isFinite(v) ? { label, text: idx2(v), value: v, strong } : { label, text: 'jeszcze nie widać' });

export const sandbox: Demo<SandboxState> = {
  params: [
    ...SHOCK_PARAMS,
    { id: 'gracze', label: 'Gracze w kohorcie', kind: 'slider', default: COHORT_SIZE, min: 100, max: 10000, step: 1, scale: 'log', values: [100, 200, 500, 1000, 2000, 5000, 10000], format: (v) => fmtInt(v) },
    { id: 'dzis', label: 'Dziś (dzień)', kind: 'slider', default: TODAY, min: 8, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'weekend', label: `Weekend ${factor(WEEKEND_FACTOR)} (soboty i niedziele)`, kind: 'toggle', default: false },
    { id: 'widok', label: 'Komórki pokazują', kind: 'choice', default: 'retencja', options: [{ value: 'retencja', label: 'retencję [%]' }, { value: 'wskaznik', label: 'wskaźnik' }] },
  ],
  init: (env: Env) => {
    const p = env.params, weak = Number(p.kohorta), bad = Number(p.dzien);
    const w = makeWorld({ size: Math.round(Number(p.gracze)), today: Number(p.dzis), weakCohort: weak, weakFactor: Number(p.mnoznikKohorty), badDay: bad, badFactor: Number(p.mnoznikDnia), weekend: Boolean(p.weekend) });
    return { grid: drawGrid(w, env), weak, bad, cellsAsIndex: p.widok === 'wskaznik' };
  },
  view: (s) => sandboxScene(s),
  readouts: (s) => {
    const g = s.grid;
    const otherRows: number[] = [], otherDays: number[] = [];
    for (let c = 1; c <= g.world.cohorts; c++) { const v = rowEffect(g, c); if (c !== s.weak && Number.isFinite(v)) otherRows.push(v); }
    for (const d of calendarDays(g)) if (d !== s.bad) otherDays.push(dayEffect(g, d));
    return [
      valueReadout(`kohorta ${s.weak}: typowy wskaźnik wiersza`, rowEffect(g, s.weak), true),
      { label: 'pozostałe kohorty', text: range(otherRows) },
      valueReadout(`dzień ${s.bad}: typowy wskaźnik przekątnej`, dayEffect(g, s.bad), true),
      { label: 'pozostałe dni kalendarza', text: range(otherDays) },
      valueReadout(`komórka ${s.weak}/d1: wskaźnik`, cellIndex(g, s.weak, 1)),
    ];
  },
  intro: `Wskaźnik komórki = retencja komórki / zwykła retencja w tym dniu od startu; typowy wskaźnik to mediana komórek wiersza albo przekątnej. Zmniejsz liczbę graczy do 100 i zmieniaj ziarno (pole „Ziarno” pod sceną): wskaźniki pojedynczych komórek skaczą wtedy o 0,1 i więcej, a słabsza kohorta potrafi zginąć w szumie. Tabela kohort potrzebuje liczebności. Włącz weekend: co 7 dni pojawiają się dwa sąsiednie wyższe ukosy (sobota i niedziela).`,
};
