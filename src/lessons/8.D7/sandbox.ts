/**
 * Lekcja 8.D7 — piaskownica: liczba testerów, odsetek przycięć w buildach, zróżnicowanie testerów, uczenie się na rundę
 * i kolejność buildów. Odczyty: sumy, liczba testerów zmiennych, Q, p (chi-kwadrat i dokładnie), szara tabela build × przycięcie.
 * Akcja „1 000 światów”: odsetek alarmów Q i (szary) tabeli build × przycięcie.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import {
  ALPHA, BUILDS, K, STREAM_SANDBOX, STREAM_WORLDS, alarmsOf, colSums, drawWorld, exactQ, isVariable, qParts, tableChi, type ExactQ, type World, type WorldsResult,
} from './model';
import { miniGrid } from './scene';

export const SANDBOX_WORLDS = 1000;
const CHUNK = 50;

interface SandboxState {
  world: World;
  rows: number[][];
  exact: ExactQ;
  worlds: WorldsResult | null;
}

export const worldOf = (env: Env): World => {
  const p = env.params;
  return {
    n: Number(p.n),
    rates: BUILDS.map((_, j) => Number(p[`r${j}`]) / 100),
    spread: Number(p.spread),
    learn: Number(p.learn) / 100,
    random: p.random === true,
  };
};

const SANDBOX_CAM = flatCamera(22, 12, [0, 0, 0]);

export const sandbox: Demo<SandboxState> = {
  intro: 'Piaskownica losuje nowych testerów według suwaków, bez przeskalowania do tabeli z kroków. Dlatego nawet przy ustawieniach domyślnych liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Zmieniaj liczbę testerów, odsetki przycięć i zróżnicowanie testerów, a potem puść „1 000 światów”. Ustaw wszystkie odsetki tak samo, żeby zobaczyć świat bez efektu.',
  params: [
    { id: 'n', label: 'liczba testerów', kind: 'slider', default: 12, min: 6, max: 60, step: 1, format: (v) => fmtInt(v) },
    ...BUILDS.map((v, j) => ({
      id: `r${j}`,
      label: `odsetek przycięć, build ${v}`,
      kind: 'slider' as const,
      default: [75, 40, 25][j],
      min: 0,
      max: 100,
      step: 5,
      format: (x: number) => `${fmtInt(x)}%`,
    })),
    { id: 'spread', label: 'zróżnicowanie testerów (0 = jednakowi, 1 = zawsze albo nigdy)', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'learn', label: 'uczenie się na rundę (punkty procentowe)', kind: 'slider', default: 0, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'random', label: 'losowa kolejność buildów', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const world = worldOf(env);
    const rows = drawWorld(world, env.rng(STREAM_SANDBOX));
    return { world, rows, exact: exactQ(rows), worlds: null };
  },
  view: (st) => {
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const d = Math.max(1, st.worlds.done);
      labels.push({ key: 'worlds', pos: [-10.6, -8.4, 0], text: `${fmtInt(st.worlds.done)} światów: Q alarmuje w ${fmtPct(st.worlds.q / d, 1)}`, style: 'value', anchor: 'left' });
      labels.push({ key: 'table', pos: [-10.6, -9.2, 0], text: `tabela build × przycięcie: ${fmtPct(st.worlds.table / d, 1)}`, style: 'muted', color: 'neutral', anchor: 'left' });
    }
    return {
      camera: SANDBOX_CAM,
      actors: [...miniGrid(st.rows, { cx: 0, top: 5.2, height: 12, id: 'pias' }), { kind: 'labels', id: 'pias-swiaty', items: labels }],
      caption: 'Wiersz to tester (bez podpisów), kolumna to build; słupki to sumy kolumn.',
    };
  },
  readouts: (st) => {
    const q = qParts(st.rows);
    const n = st.rows.length;
    const varCount = st.rows.filter(isVariable).length;
    const table = tableChi(colSums(st.rows), n);
    const known = Number.isFinite(q.Q);
    const out: Readout[] = [
      { label: 'przycięcia w buildach', text: q.C.map((x) => fmtInt(x)).join(' / '), value: q.C[0] },
      { label: 'odsetki w buildach', text: q.C.map((x) => fmtPct(x / n)).join(' / ') },
      { label: 'wszystkie przycięcia', text: fmtInt(q.N), value: q.N },
      { label: 'testerzy zmienni', text: `${fmtInt(varCount)} z ${fmtInt(n)}`, value: varCount },
      { label: 'Q', text: known ? fmtFixed(q.Q, 2) : 'brak (nikt nie zmieniał odpowiedzi)', value: known ? q.Q : undefined, strong: true },
      { label: 'wartość p (chi-kwadrat)', text: known ? fmtFixed(chi2Sf(q.Q, K - 1), 4) : '—', strong: true },
      { label: 'wartość p (dokładnie)', text: known ? fmtFixed(st.exact.p, 4) : '—' },
      { label: 'szary odczyt: tabela build × przycięcie', text: `chi-kwadrat ${fmtFixed(table.stat, 2)}, p = ${fmtFixed(table.p, 4)}` },
    ];
    if (st.worlds) {
      const d = Math.max(1, st.worlds.done);
      out.push({ label: `alarmy Q w światach (próg ${fmtPct(ALPHA)})`, text: fmtPct(st.worlds.q / d, 1), value: st.worlds.q / d });
      out.push({ label: 'alarmy szarej tabeli w światach', text: fmtPct(st.worlds.table / d, 1), value: st.worlds.table / d });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: WorldsResult = { done: 0, q: 0, table: 0 };
        for (let i = 0; i < SANDBOX_WORLDS; i++) {
          const a = alarmsOf(drawWorld(st.world, rng));
          w = { done: w.done + 1, q: w.q + (a.q ? 1 : 0), table: w.table + (a.table ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < SANDBOX_WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / SANDBOX_WORLDS : 0),
    },
  ],
};
