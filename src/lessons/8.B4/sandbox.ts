/**
 * Lekcja 8.B4 — piaskownica: liczebności, odchylenia i prawdziwy efekt osobno dla każdej grupy; odczyty obu testów na żywo,
 * słupki wariancji i trójkąty szumu, akcja „1 000 światów” (odsetek alarmów obu testów: fałszywych przy efekcie 0, inaczej moc).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA,
  BIT,
  EFFECT,
  MEAN_BEFORE,
  N_AFTER,
  N_BEFORE,
  SD_AFTER,
  SD_BEFORE,
  STREAM_DATA,
  countBit,
  drawMasks,
  lessonData,
  numsOf,
  type Data,
  type Nums,
  type WorldCfg,
} from './model';
import { POOL_DONE, dataBand, effectText, groupsText, middleBand, rateBars } from './scene';

const N_VALUES = [5, 8, 10, 15, 20, 25, 40, 60, 80, 120, 200];
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;

interface Settings {
  nBefore: number;
  nAfter: number;
  sdBefore: number;
  sdAfter: number;
  effect: number;
}

interface SandboxState {
  s: Settings;
  data: Data;
  n: Nums;
  worlds: { done: number; student: number; welch: number } | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  return { nBefore: Number(p.nBefore), nAfter: Number(p.nAfter), sdBefore: Number(p.sdBefore), sdAfter: Number(p.sdAfter), effect: Number(p.effect) };
}

const isDefault = (s: Settings): boolean => s.nBefore === N_BEFORE && s.nAfter === N_AFTER && s.sdBefore === SD_BEFORE && s.sdAfter === SD_AFTER && Math.abs(s.effect - EFFECT) < 1e-9;
const cfgOf = (s: Settings): WorldCfg => ({ n1: s.nBefore, sd1: s.sdBefore, n2: s.nAfter, sd2: s.sdAfter, effect: s.effect });

const fmtN = (n: number): string => fmtInt(n);
const fmtMs = (v: number): string => fmtNum(v, 1);

export const sandbox: Demo<SandboxState> = {
  intro: 'Przy ustawieniach domyślnych dane są te same co w krokach; po zmianie suwaka losujemy nowe sesje z tych ustawień (nowe ziarno: pole „Ziarno” pod sceną). Ustaw równe liczebności i zobacz, że t obu testów jest identyczne. Potem puść światy przy efekcie 0 (fałszywe alarmy) albo przy efekcie różnym od zera (moc). Moc porównuj dopiero wtedy, gdy przy efekcie 0 oba testy trzymają ok. 5%.',
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: N_BEFORE, values: N_VALUES, format: fmtN },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: N_AFTER, values: N_VALUES, format: fmtN },
    { id: 'sdBefore', label: 'odchylenie przed (ms)', kind: 'slider', default: SD_BEFORE, min: 1, max: 10, step: 0.5, format: fmtMs },
    { id: 'sdAfter', label: 'odchylenie po (ms)', kind: 'slider', default: SD_AFTER, min: 1, max: 10, step: 0.5, format: fmtMs },
    { id: 'effect', label: 'prawdziwy efekt (ms)', kind: 'slider', default: EFFECT, min: -5, max: 2, step: 0.1, format: fmtMs },
  ],
  init: (env) => {
    const s = settings(env);
    let data: Data;
    if (isDefault(s)) data = lessonData(env.rng(STREAM_DATA));
    else {
      const rng = env.rng(STREAM_SANDBOX);
      data = {
        before: Array.from({ length: s.nBefore }, () => MEAN_BEFORE + s.sdBefore * rng.normal()),
        after: Array.from({ length: s.nAfter }, () => MEAN_BEFORE + s.effect + s.sdAfter * rng.normal()),
      };
    }
    return { s, data, n: numsOf(data), worlds: null };
  },
  view: (st) => {
    const w = st.worlds;
    const done = Math.max(1, w?.done ?? 1);
    const rows = [
      { name: 'Student', rate: (w?.student ?? 0) / done, color: 'neutral' as const },
      { name: 'Welch', rate: (w?.welch ?? 0) / done, color: 'orange' as const, outline: true },
    ];
    const zero = Math.abs(st.s.effect) < 1e-9;
    const top = Math.max(...rows.map((r) => r.rate)) * 100;
    const domain: [number, number] = zero ? [0, top <= 12 ? 12 : top <= 30 ? 30 : top <= 60 ? 60 : 100] : [0, 100];
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...dataBand(st.data.before, st.data.after, { marks: true, band: { x0: -10.6, x1: 10.6, y0: 3.2, y1: 9.6 }, id: 'pias' }),
        ...middleBand(st.n, { pool: POOL_DONE, tri: 1, band: { x0: -10.6, x1: 1.5, y0: -1.7, y1: 1.58 }, id: 'pias-szum' }),
        ...rateBars({
          id: 'pias-swiaty',
          band: { x0: -10.6, x1: 10.6, y0: -9, y1: -2.3 },
          rows,
          domain,
          axisTitle: `odsetek światów z p poniżej ${fmtPct(ALPHA, 0)} — ${zero ? 'fałszywe alarmy' : 'moc'}${w ? `, ${fmtInt(w.done)} światów` : ''}`,
          head: `${groupsText(cfgOf(st.s))}; ${effectText(st.s.effect)}`,
          opacity: w ? 1 : 0,
          ref: zero ? 5 : null,
        }),
      ],
      caption: 'Górny pas — sesje; środkowy — wariancja łączna (szary słupek), trójkąty szumu Studenta (szary) i Welcha; dolny — światy.',
    };
  },
  readouts: (st) => {
    const n = st.n;
    const zero = Math.abs(st.s.effect) < 1e-9;
    const out: Readout[] = [
      { label: 'wariancja łączna', text: fmtFixed(n.pooledVar, 2), value: n.pooledVar },
      { label: 'błąd standardowy Studenta', text: `${fmtFixed(n.seS, 3)} ms`, value: n.seS },
      { label: 'błąd standardowy Welcha', text: `${fmtFixed(n.seW, 3)} ms`, value: n.seW },
      { label: 't Studenta', text: fmtFixed(n.tS, 2), value: n.tS, strong: true },
      { label: 't Welcha', text: fmtFixed(n.tW, 2), value: n.tW, strong: true },
      { label: 'stopnie swobody (Student / Welch)', text: `${fmtInt(n.dfS)} / ${fmtNum(n.dfW, 1)}` },
      { label: 'wartość p (Student / Welch)', text: `${fmtP(n.pS)} / ${fmtP(n.pW)}`, strong: true },
      { label: 'liczebności grup', text: n.nA === n.nB ? 'równe: t obu testów identyczne' : 'różne: t mogą się różnić' },
    ];
    if (st.worlds) {
      const d = Math.max(1, st.worlds.done);
      out.push(
        { label: `${zero ? 'fałszywe alarmy' : 'moc'} Studenta w światach`, text: fmtPct(st.worlds.student / d, 1), value: st.worlds.student / d },
        { label: `${zero ? 'fałszywe alarmy' : 'moc'} Welcha w światach`, text: fmtPct(st.worlds.welch / d, 1), value: st.worlds.welch / d },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        const cfg = cfgOf(st.s);
        let w = { done: 0, student: 0, welch: 0 };
        while (w.done < WORLDS) {
          const m = drawMasks(cfg, rng, CHUNK);
          w = { done: w.done + CHUNK, student: w.student + countBit(m, BIT.student), welch: w.welch + countBit(m, BIT.welch) };
          if (w.done < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
