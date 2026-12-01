/**
 * Lekcja 8.D8 — piaskownica: generator awarii z graczem (liczba awarii, udział mocnego sprzętu, siła związku,
 * awarii na gracza, korelacja wewnątrz gracza, scalenie GPU i sieci); odczyty: wkłady, chi-kwadrat, stopnie, p,
 * V Craméra, reszty skorygowane; akcje: tasowanie i światy bez związku.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Band } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { chiSquareIndependence, expectedCounts } from '../../stats/htest';
import {
  MIN_EXPECTED,
  PER_PLAYER_VALUES,
  RESAMPLES,
  Z_PLAIN,
  alarms,
  bonferroniZ,
  cellsOf,
  chiCritical,
  chiWith,
  cramer,
  dfOf,
  drawCrashTable,
  maxAbsAdj,
  mergeGpuNet,
  shuffleTable,
  sumsOf,
  type CrashOptions,
  type Table,
} from './model';
import { COL_NAMES, MERGED_COLS, ROW_NAMES, SANDBOX_CAM, cellName, flatNull, fmtAdj, fmtSci, residualGrid, shareBars, tableOverlay } from './scene';

const STREAM_SB = 41;
const STREAM_SHUF = 42;
const STREAM_WORLDS = 43;
export const SB_WORLDS = 1000;
const N_VALUES = [60, 150, 300, 600, 1500, 3000, 6000, 15000, 30000, 60000];

interface Shuffles {
  done: number;
  extreme: number;
}
interface Worlds {
  done: number;
  alarms: number;
  plain: number;
  bonf: number;
}
export interface SandboxState {
  opts: CrashOptions;
  merged: boolean;
  table: Table;
  shuffles: Shuffles | null;
  worlds: Worlds | null;
}

function optsOf(env: Env): CrashOptions {
  const p = env.params;
  const strong = Number(p.mocny);
  return { n: Number(p.n), hw: [(1 - strong) / 2, (1 - strong) / 2, strong], strength: Number(p.sila), perPlayer: Number(p.naGracza), rho: Number(p.rho) };
}
const tableOf = (o: CrashOptions, merged: boolean, rng: Parameters<typeof drawCrashTable>[1]): Table => {
  const t = drawCrashTable(o, rng);
  return merged ? mergeGpuNet(t) : t;
};
const usable = (t: Table): boolean => {
  const s = sumsOf(t);
  return s.rows.every((r) => r > 0) && s.cols.every((c) => c > 0);
};

const RES_BAND: Band = { x0: -9.6, x1: -0.6, y0: -1.0, y1: 4.3 };
const SHARE_BAND: Band = { x0: 0.4, x1: 9.6, y0: -1.0, y1: 4.3 };
const NULL_BAND: Band = { x0: -8.0, x1: 8.0, y0: -7.9, y1: -2.1 };

export const sandbox: Demo<SandboxState> = {
  intro: `Ustawienia domyślne losują nową tabelę z generatora o odsetkach jak w danych (nie tę z kroków). Zmieniaj liczbę awarii przy stałej sile związku: p maleje, V Craméra stoi. Ustaw siłę związku na 0 i zwiększ „awarii na gracza” — przyciskiem „${fmtInt(SB_WORLDS)} światów bez związku” sprawdź, jak często test alarmuje.`,
  params: [
    { id: 'n', label: 'liczba awarii', kind: 'slider', default: 600, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'mocny', label: 'udział mocnego sprzętu (słaby i średni po równo)', kind: 'slider', default: 0.2, min: 0.1, max: 0.6, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'sila', label: 'siła związku (0 = te same odsetki w każdym wierszu, 0,5 = jak w danych, 1 = różnice × 2)', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.05, format: (v) => fmtNum(v) },
    { id: 'naGracza', label: 'awarii na gracza', kind: 'slider', default: 1, values: PER_PLAYER_VALUES, format: (v) => fmtInt(v) },
    { id: 'rho', label: 'korelacja wewnątrz gracza', kind: 'slider', default: 0.1, min: 0, max: 0.5, step: 0.05, format: (v) => fmtNum(v) },
    { id: 'scal', label: 'scal GPU i sieć (tabela 3 × 2)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const opts = optsOf(env);
    const merged = env.params.scal === true;
    return { opts, merged, table: tableOf(opts, merged, env.rng(STREAM_SB)), shuffles: null, worlds: null };
  },
  view: (s) => {
    const cols = s.merged ? MERGED_COLS : COL_NAMES;
    const m = s.table.length * s.table[0].length;
    const r = chiSquareIndependence(s.table, { correction: false });
    return {
      camera: SANDBOX_CAM,
      actors: [...residualGrid(s.table, RES_BAND, bonferroniZ(m), cols), ...shareBars(s.table, SHARE_BAND, cols), ...flatNull(r, NULL_BAND)],
      overlays: [tableOverlay(s.table, cols)],
      caption: `Lewo: reszty skorygowane (obrys — ponad próg z poprawką na ${fmtInt(m)} komórek). Prawo: odsetki z wiersza. Dół: chi-kwadrat na tle świata bez związku.`,
    };
  },
  readouts: (s) => {
    const t = s.table;
    const cols = s.merged ? MERGED_COLS : COL_NAMES;
    const m = t.length * t[0].length;
    const out: Readout[] = [];
    const players = Math.max(1, Math.round(s.opts.n / s.opts.perPlayer));
    out.push({ label: 'awarie w tabeli (gracze × awarii na gracza)', text: `${fmtInt(sumsOf(t).total)} (${fmtInt(players)} × ${fmtInt(s.opts.perPlayer)})` });
    if (!usable(t)) {
      out.push({ label: 'uwaga', text: 'pusty wiersz albo kolumna — testu nie da się policzyć', strong: true });
      return out;
    }
    const r = chiSquareIndependence(t, { correction: false });
    const cells = cellsOf(t);
    const minE = Math.min(...expectedCounts(t).flat());
    if (minE < MIN_EXPECTED) out.push({ label: 'uwaga', text: `najmniejsze oczekiwane ${fmtFixed(minE, 1)} — poniżej ${fmtInt(MIN_EXPECTED)}, krzywa zawodzi; licz p tasowaniem`, strong: true });
    ROW_NAMES.forEach((n, i) => out.push({ label: `wkłady: ${n} (${cols.join(' / ')})`, text: cells.filter((c) => c.i === i).map((c) => fmtFixed(c.contrib, 1)).join(' / ') }));
    const bonf = bonferroniZ(m);
    const plain = cells.filter((c) => Math.abs(c.adj) > Z_PLAIN);
    const strong = cells.filter((c) => Math.abs(c.adj) > bonf);
    out.push(
      { label: 'chi-kwadrat', text: fmtFixed(r.statistic, 1), value: r.statistic, tag: 'chi', strong: true },
      { label: 'stopnie swobody', text: fmtInt(dfOf(t)) },
      { label: `granica 5% dla ${fmtInt(dfOf(t))} stopni`, text: fmtFixed(chiCritical(dfOf(t)), 2) },
      { label: 'wartość p (krzywa)', text: fmtSci(r.pValue), strong: true },
      { label: 'V Craméra', text: fmtFixed(cramer(t), 2), strong: true },
      { label: `reszty ponad ±${fmtNum(Z_PLAIN)}`, text: plain.length ? fmtList(plain.map((c) => `${cellName(c, cols)} ${fmtAdj(c.adj)}`)) : NO_VALUE },
      { label: `reszty ponad próg z poprawką (${fmtFixed(bonf, 2)})`, text: strong.length ? fmtList(strong.map((c) => `${cellName(c, cols)} ${fmtAdj(c.adj)}`)) : NO_VALUE },
    );
    if (s.shuffles) out.push({ label: `p z tasowań (${fmtInt(s.shuffles.done)})`, text: fmtFixed((s.shuffles.extreme + 1) / (s.shuffles.done + 1), 4), strong: true });
    if (s.worlds) {
      const w = s.worlds;
      out.push(
        { label: `światy bez związku: alarmy testu (${fmtInt(w.done)})`, text: fmtPct(w.alarms / w.done, 1), strong: true },
        { label: `światy z resztą ponad ±${fmtNum(Z_PLAIN)}`, text: fmtPct(w.plain / w.done, 1) },
        { label: `światy z resztą ponad ${fmtFixed(bonf, 2)}`, text: fmtPct(w.bonf / w.done, 1) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'tasuj',
      label: `tasuj ${fmtInt(RESAMPLES)} razy`,
      run: function* (s, env) {
        if (!usable(s.table)) return s;
        const sums = sumsOf(s.table);
        const exp = expectedCounts(s.table).flat();
        const obs = chiWith(s.table, exp);
        const rng = env.rng(STREAM_SHUF);
        let w: Shuffles = { done: 0, extreme: 0 };
        for (let i = 0; i < RESAMPLES; i++) {
          const x = chiWith(shuffleTable(sums.rows, sums.cols, rng), exp);
          w = { done: w.done + 1, extreme: w.extreme + (x >= obs * (1 - 1e-9) ? 1 : 0) };
          if ((i + 1) % 500 === 0 && i + 1 < RESAMPLES) yield { ...s, shuffles: w };
        }
        return { ...s, shuffles: w };
      },
      progress: (s) => (s.shuffles ? s.shuffles.done / RESAMPLES : 0),
    },
    {
      id: 'swiaty',
      label: `${fmtInt(SB_WORLDS)} światów bez związku`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        const o: CrashOptions = { ...s.opts, strength: 0 };
        const m = s.table.length * s.table[0].length;
        const bonf = bonferroniZ(m);
        const crit = chiCritical(dfOf(s.table));
        let w: Worlds = { done: 0, alarms: 0, plain: 0, bonf: 0 };
        for (let i = 0; i < SB_WORLDS; i++) {
          const t = tableOf(o, s.merged, rng);
          const ok = usable(t);
          const top = ok ? maxAbsAdj(t) : 0;
          w = { done: w.done + 1, alarms: w.alarms + (ok && alarms(t, crit) ? 1 : 0), plain: w.plain + (top > Z_PLAIN ? 1 : 0), bonf: w.bonf + (top > bonf ? 1 : 0) };
          if ((i + 1) % 50 === 0 && i + 1 < SB_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / SB_WORLDS : 0),
    },
  ],
};
