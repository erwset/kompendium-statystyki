/**
 * Lekcja 8.F4 — piaskownica: liczba sesji, udział awarii, różnica średnich, rozrzuty, kodowanie 0/1;
 * odczyty korelacji, t ze wzoru korelacji, t Studenta i Welcha, trzy wartości p, d Cohena; akcja „1 000 światów”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { cohensD, pointBiserialTest, studentTTest, welchTTest, type TestResult } from '../../stats/htest';
import { mean } from '../../stats/describe';
import {
  ALPHA, SAND_ALARM, SAND_DEFAULT, SAND_MIN_MS, SAND_N_VALUES, SAND_WORLDS, STREAM_SANDBOX, STREAM_WORLDS, drawSandbox, groupSizes, sandboxWorld, tFromR, type SandSettings,
} from './model';
import { SAND_BOX, scatterActors, Y, X } from './scene';
import { CARD_CAMERA } from '../../engine/testCard';

const CHUNK = 50;
const MAX_DOTS = 150;

interface SandboxState {
  s: SandSettings;
  /** Kolumna 1 (kodowanie) i kolumna 0 — po zamianie kodów to grupy odwrócone. */
  col1: number[];
  col0: number[];
  fail: number[];
  ok: number[];
  corr: TestResult;
  student: TestResult;
  welch: TestResult;
  d: number;
  worlds: { done: number; corr: number; welch: number } | null;
}

function settings(env: Env): SandSettings {
  const p = env.params;
  return { n: Number(p.n), share: Number(p.share), effect: Number(p.effect), sdOk: Number(p.sdOk), mult: Number(p.mult), flip: p.coding === 'a0' };
}

const domainOf = (xs: number[]): [number, number] => [Math.min(10, Math.floor(Math.min(...xs) / 5) * 5), Math.max(35, Math.ceil(Math.max(...xs) / 5) * 5)];

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje z różnicą i rozrzutami z suwaków, bez dopasowania do liczb z kroków, więc nawet przy ustawieniach domyślnych wyniki się różnią. Inne losowanie: pole „Ziarno” pod sceną. Czas klatki poniżej ${fmtInt(SAND_MIN_MS)} ms jest obcinany do tej wartości. Gdy suwak udziału wskazuje mniej niż dwie sesje w grupie, grupa dostaje dwie sesje (odczyt „sesji z awarią” pokazuje faktyczną liczbę). Na scenie jest najwyżej ${fmtInt(MAX_DOTS)} kulek w kolumnie. Zmień kodowanie: odwracają się znaki korelacji, t, d i różnicy, a wartości p stoją. „${fmtInt(SAND_WORLDS)} światów” losuje nowe zbiory z tymi samymi ustawieniami i liczy odsetek p poniżej ${fmtPct(ALPHA)}: ustaw liczbę sesji ${fmtInt(SAND_ALARM.n)}, udział awarii ${fmtInt(SAND_ALARM.share)}%, różnicę średnich zero i rozrzut grupy awarii ×${fmtNum(SAND_ALARM.mult, 0)}, żeby zobaczyć fałszywe alarmy testu korelacji obok testu Welcha.`,
  params: [
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: SAND_DEFAULT.n, values: SAND_N_VALUES, format: (v) => fmtInt(v) },
    { id: 'share', label: 'udział awarii (%)', kind: 'slider', default: SAND_DEFAULT.share, min: 1, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'effect', label: 'różnica średnich (ms)', kind: 'slider', default: SAND_DEFAULT.effect, min: 0, max: 8, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'sdOk', label: 'rozrzut bez awarii (ms)', kind: 'slider', default: SAND_DEFAULT.sdOk, min: 1, max: 5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'mult', label: 'rozrzut w sesjach z awarią (×)', kind: 'slider', default: SAND_DEFAULT.mult, min: 1, max: 4, step: 0.5, format: (v) => `×${fmtNum(v, 1)}` },
    { id: 'coding', label: 'kodowanie', kind: 'choice', default: 'a1', options: [{ value: 'a1', label: 'awaria = 1' }, { value: 'a0', label: 'awaria = 0' }] },
  ],
  init: (env) => {
    const s = settings(env);
    const { ok, fail } = drawSandbox(s, env.rng(STREAM_SANDBOX));
    const col1 = s.flip ? ok : fail;
    const col0 = s.flip ? fail : ok;
    const values = [...col1, ...col0];
    const codes = [...col1.map(() => 1), ...col0.map(() => 0)];
    return {
      s, col1, col0, fail, ok,
      corr: pointBiserialTest(values, codes),
      student: studentTTest(col0, col1),
      welch: welchTTest(col0, col1),
      d: cohensD(col0, col1).value,
      worlds: null,
    };
  },
  view: (st) => {
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const w = st.worlds;
      const done = Math.max(1, w.done);
      labels.push({ key: 'wc', pos: [X(110), Y(520), 0], text: `${fmtInt(w.done)} światów: test korelacji alarmuje w ${fmtPct(w.corr / done, 1)}`, style: 'value', anchor: 'left' });
      labels.push({ key: 'ww', pos: [X(110), Y(548), 0], text: `test Welcha alarmuje w ${fmtPct(w.welch / done, 1)}`, style: 'value', color: 'accent', anchor: 'left' });
    }
    const all = [...st.ok, ...st.fail];
    return {
      camera: CARD_CAMERA,
      actors: [...scatterActors({ id: 'pias', box: SAND_BOX, fail: st.fail, ok: st.ok, domain: domainOf(all), line: true, maxDots: MAX_DOTS, flip: st.s.flip }), { kind: 'labels', id: 'pias-worlds', items: labels }],
      caption: `Sesje w dwóch kolumnach kodu 0 i 1, kreski średnich i prosta przez nie.`,
    };
  },
  readouts: (st) => {
    const r = st.corr.statistic;
    const df = st.corr.df ?? NaN;
    const diff = mean(st.col1) - mean(st.col0);
    const { nFail } = groupSizes(st.s.n, st.s.share);
    const out: Readout[] = [
      { label: 'sesji z awarią', text: `${fmtInt(nFail)} z ${fmtInt(st.s.n)} (${fmtPct(nFail / st.s.n, 1)})`, value: nFail },
      { label: 'korelacja punktowo-dwuseryjna', text: fmtFixed(r, 3), value: r, strong: true },
      { label: 't ze wzoru korelacji', text: fmtFixed(tFromR(r, df), 2), value: tFromR(r, df) },
      { label: 't Studenta', text: fmtFixed(st.student.statistic, 2), value: st.student.statistic },
      { label: 't Welcha', text: fmtFixed(st.welch.statistic, 2), value: st.welch.statistic },
      { label: 'wartość p korelacji', text: fmtP(st.corr.pValue), value: st.corr.pValue, strong: true },
      { label: 'wartość p t Studenta', text: fmtP(st.student.pValue), value: st.student.pValue },
      { label: 'wartość p t Welcha', text: fmtP(st.welch.pValue), value: st.welch.pValue },
      { label: 'd Cohena', text: fmtFixed(st.d, 2), value: st.d },
      { label: 'różnica średnich (kolumna 1 − kolumna 0)', text: `${fmtFixed(diff, 2)} ms`, value: diff },
    ];
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      out.push({ label: 'alarmy testu korelacji w światach', text: fmtPct(st.worlds.corr / done, 1), value: st.worlds.corr / done });
      out.push({ label: 'alarmy testu Welcha w światach', text: fmtPct(st.worlds.welch / done, 1), value: st.worlds.welch / done });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SAND_WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w = { done: 0, corr: 0, welch: 0 };
        for (let i = 0; i < SAND_WORLDS; i++) {
          const a = sandboxWorld(st.s, rng);
          w = { done: w.done + 1, corr: w.corr + (a.corr ? 1 : 0), welch: w.welch + (a.welch ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < SAND_WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / SAND_WORLDS : 0),
    },
  ],
};
