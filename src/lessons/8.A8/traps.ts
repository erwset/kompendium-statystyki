/**
 * Lekcja 8.A8 — pułapka: „przy stu sesjach kształt rozkładu nie ma znaczenia”.
 * Pokaz: zestaw sesji ze światem bez zmiany rozrzutu, udział sesji z przycięciami albo ogon jak t; akcja „1 000 światów”.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { varianceChiSquareTest, type TestResult } from '../../stats/htest';
import {
  ALPHA,
  OFFLINE_MIX,
  OFFLINE_SHARES,
  OFFLINE_T,
  SD_NORM,
  STREAM_TRAP,
  STREAM_WORLDS,
  STUTTER_RATIO,
  T_DF,
  TRAP_N_VALUES,
  TRAP_WORLDS,
  alarmOnSample,
  drawSample,
  sampleSd,
  type Shape,
} from './model';
import { alarmStrip, sampleDots } from './scene';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const DOTS = { x0: -10, x1: 10, y0: 0.3, y1: 5.9 };
const STRIP = { x0: -10, x1: 10, y0: -5.4, y1: -1.8 };
const CHUNK = 50;
const SHARES = [0, 1, 2, 3, 5, 10];

interface TrapState {
  n: number;
  share: number;
  shape: Shape;
  xs: number[];
  test: TestResult;
  worlds: { done: number; alarms: number } | null;
}

const settings = (env: Env): { n: number; share: number; shape: Shape } => ({
  n: Number(env.params.n),
  share: Number(env.params.share) / 100,
  shape: env.params.ksztalt === 'ogon-t' ? 'ogon-t' : 'przyciecia',
});

/** Odsetek policzony offline (milion światów) dla ustawień pokazu. */
export function offlineRate(n: number, share: number, shape: Shape): number | null {
  if (shape === 'ogon-t') return OFFLINE_T[n] ?? null;
  const k = OFFLINE_SHARES.indexOf(share);
  const row = OFFLINE_MIX[n];
  return row && k >= 0 ? row[k] : null;
}

const SHARE_5 = OFFLINE_SHARES[OFFLINE_SHARES.length - 2];
const [N_SMALL, N_MID, N_BIG] = TRAP_N_VALUES;
const mix = (n: number): string => fmtPct(offlineRate(n, SHARE_5, 'przyciecia') ?? NaN, 0);
const tail = (n: number): string => fmtPct(offlineRate(n, 0, 'ogon-t') ?? NaN, 0);

const demo: Demo<TrapState> = {
  intro: `Świat bez zmiany rozrzutu: odchylenie całości zawsze równe normie ${fmtFixed(SD_NORM, 1)} ms, a test obiecuje ${fmtPct(ALPHA)} fałszywych alarmów. Wybierz liczbę sesji i kształt, potem puść ${fmtInt(TRAP_WORLDS)} światów.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N_MID, values: TRAP_N_VALUES, format: (v) => fmtInt(v) },
    {
      id: 'share',
      label: 'udział sesji z przycięciami (%)',
      help: `Sesje z przycięciami mają ${STUTTER_RATIO} razy większy rozrzut; działa przy kształcie „przycięcia”.`,
      kind: 'slider',
      default: Math.round(SHARE_5 * 100),
      values: SHARES,
      format: (v) => fmtInt(v),
    },
    {
      id: 'ksztalt',
      label: 'kształt danych',
      kind: 'choice',
      default: 'przyciecia',
      options: [
        { value: 'przyciecia', label: 'dzwon z przycięciami' },
        { value: 'ogon-t', label: `ogon jak rozkład t (${T_DF} stopni swobody)` },
      ],
    },
  ],
  init: (env) => {
    const s = settings(env);
    const xs = drawSample(s.n, SD_NORM, s.share, s.shape, env.rng(STREAM_TRAP));
    return { ...s, xs, test: varianceChiSquareTest(xs, SD_NORM, 'two-sided'), worlds: null };
  },
  view: (st) => {
    const rate = st.worlds ? st.worlds.alarms / Math.max(1, st.worlds.done) : null;
    return {
      camera: CAM,
      actors: [
        ...sampleDots('pul', st.xs, DOTS, `${fmtInt(st.n)} sesji (jeden zestaw)`),
        ...alarmStrip({ id: 'pul', band: STRIP, rate, text: st.worlds ? `${fmtInt(st.worlds.done)} światów: alarmy ${fmtPct(rate ?? 0, 1)}` : '', color: 'orange' }),
      ],
      caption: 'Jeden zestaw sesji; słupek — odsetek światów, w których test alarmuje mimo braku zmiany rozrzutu.',
    };
  },
  readouts: (st) => {
    const out: Readout[] = [
      { label: 'odchylenie z próby (ten zestaw)', text: `${fmtFixed(sampleSd(st.xs), 2)} ms`, value: sampleSd(st.xs) },
      { label: 'wartość p (ten zestaw)', text: fmtP(st.test.pValue), value: st.test.pValue },
    ];
    const off = offlineRate(st.n, st.share, st.shape);
    if (off !== null) out.push({ label: 'rachunek na milionie światów', text: fmtPct(off, 1), value: off });
    if (st.worlds) out.push({ label: `alarmy w ${fmtInt(TRAP_WORLDS)} światach`, text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów bez zmiany rozrzutu`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          w = { done: w.done + 1, alarms: w.alarms + (alarmOnSample(drawSample(st.n, SD_NORM, st.share, st.shape, rng), SD_NORM) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.A8-t1',
    title: 'Przy stu sesjach kształt nie ma znaczenia',
    claim: `„Mam ${fmtInt(N_BIG)} sesji, więc kształt rozkładu nie ma znaczenia.”`,
    body: `Kusi, bo przy średnich więcej danych pomagało: [[centralne twierdzenie graniczne]] zamienia je w dzwon (zob. 6.3). Ale test wariancji ocenia rozrzut rozrzutu, a wariancja z próby zależy od ogonów. Przy grubszym ogonie skacze bardziej i z liczbą sesji nie dochodzi do dzwonu — błąd nie maleje, tylko rośnie. Gdy ${fmtPct(SHARE_5, 0)} sesji to sesje z przycięciami (${STUTTER_RATIO} razy większy rozrzut, odchylenie całości nadal ${fmtFixed(SD_NORM, 1)} ms), test obiecujący ${fmtPct(ALPHA)} alarmuje w ok. ${mix(N_SMALL)} światów przy ${fmtInt(N_SMALL)} sesjach, w ok. ${mix(N_MID)} przy ${fmtInt(N_MID)} i w ok. ${mix(N_BIG)} przy ${fmtInt(N_BIG)}. Z ogonem jak w rozkładzie t o ${T_DF} stopniach swobody: ok. ${tail(N_SMALL)}, ${tail(N_MID)} i ${tail(N_BIG)}.`,
    watch: `Zostaw „dzwon z przycięciami”, ustaw udział ${fmtInt(SHARE_5 * 100)}% i puść ${fmtInt(TRAP_WORLDS)} światów dla ${fmtInt(N_SMALL)}, ${fmtInt(N_MID)} i ${fmtInt(N_BIG)} sesji: słupek rośnie z liczbą sesji. Potem wybierz ogon jak rozkład t.`,
    demo,
    fix: { lessonId: '8.B14', text: 'Testy rozrzutu odporne na kształt: Levene i Brown–Forsythe' },
  },
];
