/**
 * Lekcja 8.E1 — pułapki: (1) „test nie odrzucił — generator jest równomierny” (moc przy 600 startach),
 * (2) „liczę zdarzenia, nie losowania” (odrodzenia w tej samej strefie przy idealnym generatorze).
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Band } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, ParamDef, Trap } from '../../engine/types';
import { chiSquareGoodnessOfFit } from '../../stats/htest';
import { ALPHA, OFFLINE_POWER, OFFLINE_WORLDS, OFFLINE_RESPAWN, RESPAWN_VALUES, SHARES, TARAS, TASK_N, drawStarts, expectedOf, startsAlarm, type StartOptions } from './model';
import { FLAT_CAM, ZONE_NAMES, bars, pText } from './scene';
import { TARAS_VALUES } from './sandbox';

export const TRAP_WORLDS = 1000;
const STREAM_EX = 51;
const STREAM_W = 52;
const BAND: Band = { x0: -9.6, x1: 1.6, y0: -3.6, y1: 4.5 };
const BAR_X = 5.6;
const BASE = -3.6;
const SCALE = 6;

interface WorldsState {
  opts: StartOptions;
  counts: number[];
  done: number;
  hits: number;
}

function worldsDemo(params: ParamDef[], optsOf: (env: Env) => StartOptions, intro: string): Demo<WorldsState> {
  return {
    params,
    intro,
    init: (env) => {
      const opts = optsOf(env);
      return { opts, counts: drawStarts(opts, env.rng(STREAM_EX)), done: 0, hits: 0 };
    },
    view: (s) => {
      const exp = expectedOf(s.counts, SHARES);
      const b = bars({ id: 'log', names: ZONE_NAMES, obs: s.counts, exp, band: BAND, height: 5.2, vmax: Math.max(...s.counts, ...exp), title: 'jeden log: słupek — starty, obrys — oczekiwane', contribOpacity: 0, contribDigits: 2, resOpacity: 0 });
      const rate = s.done > 0 ? s.hits / s.done : 0;
      const h = (v: number): number => Math.max(0.001, v * SCALE);
      const items: BlockItem[] = [{ key: 'bar', pos: [BAR_X, BASE + h(rate) / 2, 0], size: [2.2, h(rate), 0.05], color: rate > ALPHA * 1.5 ? 'orange' : 'blue' }];
      const labels: LabelItem[] = [
        { key: 'rate', pos: [BAR_X, BASE + h(rate) + 0.5, 0], text: s.done > 0 ? fmtPct(rate, 1) : '—', style: 'value', anchor: 'center' },
        { key: 'alpha', pos: [BAR_X + 1.5, BASE + h(ALPHA), 0], text: fmtPct(ALPHA), style: 'muted', anchor: 'left' },
        { key: 'name', pos: [BAR_X, BASE - 0.5, 0], text: `alarmy w ${fmtInt(s.done)} światach`, style: 'muted', anchor: 'center' },
      ];
      return {
        camera: FLAT_CAM,
        actors: [
          ...b.actors,
          { kind: 'blocks', id: 'alarmy', shape: 'box', items },
          { kind: 'lines', id: 'alarmy-prog', series: [{ key: 'a', points: [[BAR_X - 1.5, BASE + h(ALPHA), 0.1], [BAR_X + 1.5, BASE + h(ALPHA), 0.1]], color: 'ink', width: 2, dashed: true }] },
          { kind: 'labels', id: 'alarmy-podpisy', items: labels },
        ],
        caption: `Lewo: jeden log ${fmtInt(s.counts.reduce((a, c) => a + c, 0))} startów. Prawo: jak często test alarmuje (p < ${fmtFixed(ALPHA, 2)}) w światach o tych ustawieniach.`,
      };
    },
    readouts: (s) => {
      const r = chiSquareGoodnessOfFit(s.counts, SHARES);
      return [
        { label: 'ten log: chi-kwadrat', text: fmtFixed(r.statistic, 2) },
        { label: 'ten log: wartość p', text: pText(r.pValue) },
        { label: `alarmy w ${fmtInt(s.done)} światach`, text: s.done > 0 ? fmtPct(s.hits / s.done, 1) : '—', strong: true },
      ];
    },
    actions: [
      {
        id: 'swiaty',
        label: `${fmtInt(TRAP_WORLDS)} światów`,
        run: function* (s, env) {
          const rng = env.rng(STREAM_W);
          let w = { ...s, done: 0, hits: 0 };
          for (let i = 0; i < TRAP_WORLDS; i++) {
            w = { ...w, done: w.done + 1, hits: w.hits + (startsAlarm(drawStarts(s.opts, rng), false) ? 1 : 0) };
            if ((i + 1) % 50 === 0 && i + 1 < TRAP_WORLDS) yield w;
          }
          return w;
        },
        progress: (s) => s.done / TRAP_WORLDS,
      },
    ],
  };
}

const P14 = OFFLINE_POWER[0];
const powerDemo = worldsDemo(
  [
    { id: 'taras', label: 'prawdziwy udział Tarasu', kind: 'slider', default: P14.taras, values: TARAS_VALUES, format: (v) => fmtPct(v, 1) },
    { id: 'n', label: 'liczba startów', kind: 'slider', default: TASK_N, values: [TASK_N, 2 * TASK_N, 5 * TASK_N, 10 * TASK_N], format: (v) => fmtInt(v) },
  ],
  (env) => ({ n: Number(env.params.n), taras: Number(env.params.taras), respawns: 1 }),
  `Generator jest wadliwy: Taras dostaje ${fmtPct(P14.taras)} startów zamiast ${fmtPct(SHARES[TARAS], 1)}. Przycisk liczy ${fmtInt(TRAP_WORLDS)} takich logów.`,
);

const respawnDemo = worldsDemo(
  [{ id: 'odrodzenia', label: 'odrodzeń w tej samej strefie po jednym losowaniu', kind: 'slider', default: 1, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) }],
  (env) => ({ n: TASK_N, taras: SHARES[TARAS], respawns: Number(env.params.odrodzenia) }),
  `Generator jest idealny (udziały ze specyfikacji). W logu ${fmtInt(TASK_N)} startów, ale po jednym losowaniu gracz odradza się kilka razy w tej samej strefie.`,
);

const mIdx = RESPAWN_VALUES.indexOf(3);

export const traps: Trap[] = [
  {
    id: 'brak-sygnalu',
    title: 'Brak alarmu to nie dowód zgodności',
    claim: `„p = ${fmtNum(0.3)}, odhaczone — generator jest równomierny”`,
    body: `Test nie odrzucił — to znaczy tylko, że w tych danych nie było dość sygnału. Przy ${fmtInt(TASK_N)} startach generator, który daje Tarasowi ${fmtPct(P14.taras)} zamiast ${fmtPct(SHARES[TARAS], 1)}, zostaje wykryty tylko w ok. ${fmtPct(P14.rate)} przypadków ([[moc testu]], ${fmtInt(OFFLINE_WORLDS)} światów offline). Przy ${fmtPct(OFFLINE_POWER[2].taras)} — w ok. ${fmtPct(OFFLINE_POWER[2].rate)}. Brak dowodu niezgodności nie jest dowodem zgodności; wniosek „równomierny” wymaga dużego logu albo testu równoważności.`,
    watch: `Przy domyślnych ustawieniach kliknij „${fmtInt(TRAP_WORLDS)} światów” — alarmów będzie ok. ${fmtPct(P14.rate)}. Potem ustaw ${fmtInt(10 * TASK_N)} startów i powtórz: usterka prawie zawsze zostaje wykryta.`,
    demo: powerDemo,
    fix: { lessonId: '7.12', text: 'testy równoważności' },
  },
  {
    id: 'odrodzenia',
    title: 'Liczę zdarzenia, nie losowania',
    claim: `„Mam ${fmtInt(TASK_N)} startów w logu, każdy to osobna obserwacja”`,
    body: `Test zakłada, że każdy start to osobne losowanie. Jeśli po jednym losowaniu gracz odradza się kilka razy w tej samej strefie, starty nie są niezależne: ${fmtInt(TASK_N)} startów to np. tylko ${fmtInt(TASK_N / RESPAWN_VALUES[mIdx])} losowań powielonych ${krotnie(RESPAWN_VALUES[mIdx])}, a chi-kwadrat rośnie mniej więcej tyle razy, ile odrodzeń. Przy idealnym generatorze test alarmuje wtedy nie w ${fmtPct(ALPHA)} światów, tylko w ok. ${fmtPct(OFFLINE_RESPAWN[mIdx])} (zadanie 3).`,
    watch: `Zwiększaj odrodzenia i klikaj „${fmtInt(TRAP_WORLDS)} światów”: przy ${fmtCountCase(RESPAWN_VALUES[0], 'odrodzeniu', 'odrodzeniach')} alarmy to ok. ${fmtPct(ALPHA)}, przy ${fmtCountCase(RESPAWN_VALUES[mIdx], 'odrodzeniu', 'odrodzeniach')} — ponad połowa.`,
    demo: respawnDemo,
    fix: { lessonId: '7.11', text: 'założenia testów' },
  },
];
