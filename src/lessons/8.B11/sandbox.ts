/**
 * Lekcja 8.B11 — piaskownica: cztery liczby tabeli, poprawka Yatesa, „liczby / procenty”;
 * odczyty: oczekiwane, wkłady, χ², p, z z testu dwóch odsetków, p Fishera, różnica odsetków; akcja „2 000 tasowań”.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtP } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { K_AFTER, K_BEFORE, MIN_EXPECTED, N_SESSIONS, PER_ROW, RESAMPLES, STREAM_SANDBOX, cellsOf, chi, fisherP, percentTable, sumsOf, tableOf, zTestOf, chiFromBefore, shuffledBefore, type Data, type Table } from './model';
import { COL_NAMES, ROW_NAMES, flatScene, pText } from './scene';

const MAX = 5000;
const CHUNK = 100;

interface SandboxState {
  data: Data;
  /** awarie przycięte do liczby sesji */
  clipped: boolean;
  yates: boolean;
  percent: boolean;
  shuffles: { done: number; extreme: number } | null;
}

function dataOf(env: Env): { data: Data; clipped: boolean } {
  const p = env.params;
  const nBefore = Number(p.nB);
  const nAfter = Number(p.nA);
  const kB = Number(p.kB);
  const kA = Number(p.kA);
  return { data: { kBefore: Math.min(kB, nBefore), nBefore, kAfter: Math.min(kA, nAfter), nAfter }, clipped: kB > nBefore || kA > nAfter };
}

/** Tabela, na której liczymy χ²: liczby sesji albo procenty wiersza. */
const shownTable = (s: SandboxState): Table => (s.percent ? percentTable(tableOf(s.data)) : tableOf(s.data));
const fin = (x: number, d: number): string => (Number.isFinite(x) ? fmtFixed(x, d) : NO_VALUE);

export const sandbox: Demo<SandboxState> = {
  intro: `Ustawienia domyślne to tabela z kroków. Przełącz „procenty” i patrz, jak spada χ², choć odsetki są te same. Potem zmniejsz liczby sesji do kilkunastu i porównaj p z krzywej z dokładnym p Fishera. Przycisk „${fmtInt(RESAMPLES)} tasowań” liczy odpowiednik symulacyjny dla liczb sesji.`,
  params: [
    { id: 'kB', label: 'awarie przed', kind: 'slider', default: K_BEFORE, min: 0, max: MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'nB', label: 'sesje przed', kind: 'slider', default: N_SESSIONS, min: 1, max: MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'kA', label: 'awarie po', kind: 'slider', default: K_AFTER, min: 0, max: MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'nA', label: 'sesje po', kind: 'slider', default: N_SESSIONS, min: 1, max: MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'yates', label: 'poprawka Yatesa', kind: 'toggle', default: false },
    { id: 'procenty', label: 'wpisz procenty zamiast liczb', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const { data, clipped } = dataOf(env);
    return { data, clipped, yates: env.params.yates === true, percent: env.params.procenty === true, shuffles: null };
  },
  view: (s) => {
    const t = shownTable(s);
    const r = chi(t, s.yates);
    return flatScene(t, r, s.percent ? `Tabela w procentach wiersza: każdy wiersz udaje ${fmtInt(PER_ROW)} sesji.` : 'Paski: część wiersza z awarią. Dół: χ² na tle rozkładu chi-kwadrat o 1 stopniu swobody.', s.percent ? 'w kratkach: procent (oczekiwany)' : undefined);
  },
  readouts: (s) => {
    const t = shownTable(s);
    const cells = cellsOf(t, s.yates);
    const r = chi(t, s.yates);
    const counts = tableOf(s.data);
    const z = zTestOf(s.data);
    const minE = Math.min(...cells.map((c) => c.exp));
    const sums = sumsOf(counts);
    const fisher = sums.cols[0] > 0 && sums.cols[1] > 0 ? fisherP(counts) : NaN;
    const out: Readout[] = [];
    if (s.clipped) out.push({ label: 'uwaga', text: 'awarii nie może być więcej niż sesji — przycięte do liczby sesji' });
    cells.forEach((c, i) => out.push({ label: `oczekiwane: ${ROW_NAMES[Math.floor(i / 2)]}, ${COL_NAMES[i % 2]}`, text: fin(c.exp, 1), value: c.exp, strong: c.exp === minE && c.exp < MIN_EXPECTED }));
    out.push({ label: minE < MIN_EXPECTED ? `najmniejsza oczekiwana: poniżej ${fmtInt(MIN_EXPECTED)} — krzywa zawodzi` : 'najmniejsza oczekiwana', text: fin(minE, 1), value: minE });
    cells.forEach((c, i) => out.push({ label: `wkład: ${ROW_NAMES[Math.floor(i / 2)]}, ${COL_NAMES[i % 2]}`, text: fin(c.contrib, 3) }));
    out.push(
      { label: s.yates ? 'χ² z poprawką Yatesa' : 'χ²', text: fin(r.statistic, 3), value: Number.isFinite(r.statistic) ? r.statistic : undefined, tag: 'chi', strong: true },
      { label: 'wartość p (chi-kwadrat, 1 stopień swobody)', text: pText(r.pValue), strong: true },
      { label: 'z z testu dwóch odsetków (liczby sesji)', text: fin(z.statistic, 3) },
      { label: 'p Fishera, dokładnie (liczby sesji)', text: pText(fisher) },
      { label: 'różnica odsetków przed − po (punkty procentowe)', text: fin((100 * s.data.kBefore) / s.data.nBefore - (100 * s.data.kAfter) / s.data.nAfter, 2) },
    );
    if (s.shuffles) out.push({ label: `p z tasowań (${fmtInt(s.shuffles.done)}, liczby sesji, bez poprawki)`, text: fmtP((s.shuffles.extreme + 1) / (s.shuffles.done + 1)), strong: true });
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(RESAMPLES)} tasowań`,
      run: function* (s, env) {
        const sums = sumsOf(tableOf(s.data));
        const observed = chi(tableOf(s.data)).statistic;
        if (!Number.isFinite(observed)) return s;
        const rng = env.rng(STREAM_SANDBOX);
        let w = { done: 0, extreme: 0 };
        for (let i = 0; i < RESAMPLES; i++) {
          const x = chiFromBefore(shuffledBefore(sums.cols[0], sums.total, sums.rows[0], rng), sums);
          w = { done: w.done + 1, extreme: w.extreme + (x >= observed * (1 - 1e-9) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < RESAMPLES) yield { ...s, shuffles: w };
        }
        return { ...s, shuffles: w };
      },
      progress: (s) => (s.shuffles ? s.shuffles.done / RESAMPLES : 0),
    },
  ],
};
