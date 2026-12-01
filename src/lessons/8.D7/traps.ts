/**
 * Lekcja 8.D7 — pułapka: „trzy odsetki, więc chi-kwadrat dla tabeli build × przycięcie”.
 * Pokaz: buildy bez efektu, 24 testerów; suwak zróżnicowania testerów i akcja „1 000 światów” (alarmy Q i szarej tabeli).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import { ALPHA, BUILDS, K, STREAM_TRAP, alarmsOf, colSums, drawWorld, lessonData, qParts, tableChi, type World, type WorldsResult } from './model';
import { miniGrid, testers } from './scene';

export const TRAP_N = 24;
export const TRAP_RATE = 0.4;
export const TRAP_SPREADS = [0, 0.3, 0.6, 0.9];
export const TRAP_WORLDS = 1000;
const CHUNK = 50;
const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BASE = -3.4;
const SCALE_MAX = 0.12;
const BAR_H = 6.2;

interface TrapState {
  world: World;
  rows: number[][];
  worlds: WorldsResult | null;
}

const worldOf = (spread: number): World => ({ n: TRAP_N, rates: BUILDS.map(() => TRAP_RATE), spread, learn: 0, random: true });
const barHeight = (rate: number): number => (Math.min(rate, SCALE_MAX) / SCALE_MAX) * BAR_H;

const demo: Demo<TrapState> = {
  intro: `Buildy bez efektu: w każdym buildzie ${fmtPct(TRAP_RATE)} szansy na przycięcie, ${testers(TRAP_N)}. Ustaw zróżnicowanie testerów, potem puść ${fmtInt(TRAP_WORLDS)} światów.`,
  params: [{ id: 'spread', label: 'zróżnicowanie testerów (0 = jednakowi, 1 = zawsze albo nigdy)', kind: 'slider', default: 0, values: TRAP_SPREADS, format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const spread = Number(env.params.spread);
    const world = worldOf(spread);
    return { world, rows: drawWorld(world, env.rng(STREAM_TRAP)), worlds: null };
  },
  view: (s) => {
    const done = s.worlds !== null;
    const d = Math.max(1, s.worlds?.done ?? 1);
    const rates = [(s.worlds?.q ?? 0) / d, (s.worlds?.table ?? 0) / d];
    const xs = [5.8, 9.2];
    const bars: BlockItem[] = rates.map((r, i) => ({ key: `b${i}`, pos: [xs[i], BASE + Math.max(barHeight(r), 0.01) / 2, 0], size: [2, Math.max(barHeight(r), 0.01), 0.1], color: i === 0 ? 'orange' : 'neutral', opacity: done ? 1 : 0 }));
    const labels: LabelItem[] = [
      ...rates.map((r, i): LabelItem => ({ key: `v${i}`, pos: [xs[i], BASE + barHeight(r) + 0.5, 0], text: fmtPct(r, 1), style: 'value', color: i === 0 ? 'orange' : 'neutral', opacity: done ? 1 : 0 })),
      { key: 'n0', pos: [xs[0], BASE - 0.5, 0], text: 'Q Cochrana', style: 'normal', opacity: done ? 1 : 0 },
      { key: 'n1', pos: [xs[1], BASE - 0.5, 0], text: `tabela ${fmtInt(K)} × 2`, style: 'muted', opacity: done ? 1 : 0 },
      { key: 'thr', pos: [2.4, BASE + barHeight(ALPHA) + 0.4, 0], text: `próg ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left', opacity: done ? 1 : 0 },
      { key: 'h1', pos: [2.4, 0.9, 0], text: `Puść „${fmtInt(TRAP_WORLDS)} światów”,`, style: 'muted', anchor: 'left', opacity: done ? 0 : 1 },
      { key: 'h2', pos: [2.4, 0.3, 0], text: 'żeby zobaczyć odsetki alarmów.', style: 'muted', anchor: 'left', opacity: done ? 0 : 1 },
    ];
    return {
      camera: CAM,
      actors: [
        ...miniGrid(s.rows, { cx: -5, top: 3.2, height: 6.6, id: 'pul' }),
        { kind: 'blocks', id: 'pul-alarmy', shape: 'box', items: bars },
        { kind: 'lines', id: 'pul-prog', series: [{ key: 'p', points: [[2.4, BASE + barHeight(ALPHA), 0.1], [10.8, BASE + barHeight(ALPHA), 0.1]], color: 'ink', dashed: true, width: 2, opacity: done ? 1 : 0 }] },
        { kind: 'labels', id: 'pul-wyniki', items: labels },
      ],
      caption: 'Jeden świat bez efektu (po lewej) i odsetki alarmów w wielu takich światach (po prawej).',
    };
  },
  readouts: (s) => {
    const q = qParts(s.rows);
    const table = tableChi(colSums(s.rows), s.rows.length);
    const out: Readout[] = [
      { label: 'Q (ten świat)', text: Number.isFinite(q.Q) ? fmtFixed(q.Q, 2) : '—', value: Number.isFinite(q.Q) ? q.Q : undefined },
      { label: 'wartość p Q (ten świat)', text: Number.isFinite(q.Q) ? fmtP(chi2Sf(q.Q, K - 1)) : '—' },
      { label: 'wartość p tabeli build × przycięcie (ten świat)', text: fmtP(table.p) },
    ];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      out.push({ label: 'odsetek alarmów Q', text: fmtPct(s.worlds.q / d, 1), value: s.worlds.q / d, strong: true });
      out.push({ label: 'odsetek alarmów tabeli build × przycięcie', text: fmtPct(s.worlds.table / d, 1), value: s.worlds.table / d, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP + 100);
        let w: WorldsResult = { done: 0, q: 0, table: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.world, rng));
          w = { done: w.done + 1, q: w.q + (a.q ? 1 : 0), table: w.table + (a.table ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

const L = qParts(lessonData().rows);

export const traps: Trap[] = [
  {
    id: '8.D7-t1',
    title: 'Odsetki z buildów wrzucone do tabeli build × przycięcie',
    claim: `„Mam przycięcia ${L.C.map((x) => fmtInt(x)).join(' / ')} z ${fmtInt(L.n)}. Wrzucę to do tabeli build × przycięcie i policzę chi-kwadrat niezależności jak w 8.D8.”`,
    body: `Tabela build × przycięcie zakłada, że w ${fmtInt(K)} kolumnach stoi ${fmtInt(L.n * K)} różnych testerów. Tu każdy tester występuje ${fmtInt(K)} razy, a jego skłonność do przycięć łączy jego kolumny: tester „zawsze tak” dokłada kafel do każdej kolumny naraz. Sumy kolumn wahają się wtedy mniej, niż zakłada tabela, więc jej statystyka wychodzi za mała i test alarmuje rzadziej, niż obiecuje (traci moc). Q Cochrana porównuje każdego testera tylko z nim samym, więc przy żadnym zróżnicowaniu nie alarmuje częściej niż obiecane ${fmtPct(ALPHA)}. Przy największym zróżnicowaniu odsetek spada trochę poniżej progu, bo zmiennych testerów zostaje tylko kilku, a przybliżenie chi-kwadrat jest wtedy ostrożne (krok „Świat bez efektu”).`,
    watch: `Zostaw zróżnicowanie na ${fmtNum(TRAP_SPREADS[0], 1)} i puść ${fmtInt(TRAP_WORLDS)} światów: oba testy alarmują w okolicy ${fmtPct(ALPHA)}. Potem ustaw największe zróżnicowanie i puść znowu: szary odczyt tabeli spada prawie do zera, a Q zostaje przy progu albo trochę poniżej.`,
    demo,
    fix: { lessonId: '8.C5', text: 'Test McNemara dla tych samych jednostek' },
  },
];
