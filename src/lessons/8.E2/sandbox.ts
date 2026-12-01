/**
 * Lekcja 8.E2 — piaskownica: liczba odstępów, prawdziwy mechanizm, średnia w specyfikacji, zaokrąglenie danych,
 * średnia krzywej z danych. Odczyty KS na żywo; akcja „1 000 meczów”: odsetek alarmów (mecze z prawdziwego mechanizmu)
 * i wartość p z symulacji (mecze ze specyfikacji, z dopasowaniem średniej w każdym, gdy przełącznik jest włączony).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean } from '../../stats/describe';
import { ksOneSample } from '../../stats/htest';
import { ALPHA, N, ROUND_VALUES, SPEC_MEAN, STREAM_SANDBOX, STREAM_SANDBOX_WORLDS, UNIF, critical, dSorted, drawGaps, expCdf, kolmogorovAsymptoticSf, scan, type Mechanism } from './model';
import { ksChart } from './scene';

const N_VALUES = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
const WORLDS = 1000;
const CHUNK = 50;
const CAM = flatCamera(14, 13, [0, 0, 0]);
const BAND = { x0: -6.6, x1: 6.6, y0: -5.6, y1: 5.6 };

interface Settings {
  n: number;
  mech: Mechanism;
  specMean: number;
  round: number;
  fit: boolean;
}
interface Worlds {
  done: number;
  alarms: number;
  /** Mecze ze specyfikacji z D co najmniej takim jak w danych. */
  above: number;
}
interface SandboxState {
  s: Settings;
  gaps: number[];
  worlds: Worlds | null;
}

function settings(env: Env): Settings {
  const p = env.params;
  const mech: Mechanism = p.mechanizm === 'jednostajny' ? 'jednostajny' : p.mechanizm === 'mieszanka' ? 'mieszanka' : 'wykladniczy';
  return { n: Number(p.n), mech, specMean: Number(p.srednia), round: Number(p.zaokraglenie), fit: p.zdanych === true };
}

const curveMean = (s: Settings, xs: ArrayLike<number>): number => (s.fit ? Math.max(mean(xs), 1e-9) : s.specMean);

export const sandbox: Demo<SandboxState> = {
  intro: `Ustawienia domyślne: ${fmtInt(N)} odstępów z generatora zgodnego ze specyfikacją (nowe losowanie, nie dane z karty). Zmieniaj mechanizm, średnią w specyfikacji i zaokrąglenie; przełącznik „średnia krzywej z danych” pokazuje, co się dzieje, gdy krzywą dopasujemy do tych samych odstępów. Akcja „${fmtInt(WORLDS)} meczów” losuje mecze z prawdziwego mechanizmu (odsetek alarmów KS z tablicy) i mecze ze specyfikacji (wartość p z symulacji, z dopasowaniem średniej w każdym, gdy przełącznik jest włączony).`,
  params: [
    { id: 'n', label: 'liczba odstępów', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    {
      id: 'mechanizm', label: 'prawdziwy mechanizm', kind: 'choice', default: 'wykladniczy',
      options: [
        { value: 'wykladniczy', label: `wykładniczy, średnia ${fmtInt(SPEC_MEAN)} s` },
        { value: 'jednostajny', label: `jednostajny ${fmtInt(UNIF[0])}–${fmtInt(UNIF[1])} s` },
        { value: 'mieszanka', label: 'mieszanka pół na pół' },
      ],
    },
    { id: 'srednia', label: 'średnia w specyfikacji (s)', kind: 'slider', default: SPEC_MEAN, min: 10, max: 60, step: 5, format: (v) => fmtInt(v) },
    { id: 'zaokraglenie', label: 'zaokrąglenie danych (s)', kind: 'slider', default: 0, values: ROUND_VALUES, format: (v) => (v === 0 ? 'brak' : fmtInt(v)) },
    { id: 'zdanych', label: 'średnia krzywej z danych', kind: 'toggle', default: false, help: 'Krzywa dostaje średnią z tych samych odstępów zamiast średniej ze specyfikacji.' },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, gaps: drawGaps(env.rng(STREAM_SANDBOX), s.n, s.mech, s.round), worlds: null };
  },
  view: (st) => ({
    camera: CAM,
    actors: ksChart(st.gaps, { band: BAND, id: 'pias', specMean: curveMean(st.s, st.gaps), gaps: 1, dMark: 1, dLabel: 'corner', curveName: st.s.fit ? 'krzywa z danych' : 'specyfikacja' }),
    caption: st.s.fit ? 'Krzywa dopasowana do tych samych danych — zwykle leży bliżej schodków niż specyfikacja.' : `Schodki ${fmtInt(st.gaps.length)} odstępów kontra krzywa wykładnicza ze średnią ${fmtInt(st.s.specMean)} s.`,
  }),
  readouts: (st) => {
    const m = curveMean(st.s, st.gaps);
    const sc = scan(st.gaps, m);
    const n = st.gaps.length;
    const exact = n <= 1000;
    const p = ksOneSample(st.gaps, expCdf(m), { method: exact ? 'exact' : 'asymptotic' }).pValue;
    const crit = critical(n);
    const out: Readout[] = [
      { label: 'D i jego miejsce', text: `${fmtFixed(sc.d, 3)} przy ${fmtNum(sc.xs[sc.at], 1)} s`, value: sc.d, tag: 'wynik', strong: true },
      { label: 'największy odstęp nad krzywą / pod krzywą', text: `${fmtFixed(sc.dPlus, 3)} / ${fmtFixed(sc.dMinus, 3)}` },
      { label: `wartość p z tablicy (${exact ? 'dokładnie' : 'przybliżenie'})`, text: fmtP(p), value: p, strong: true },
      { label: 'wartość p z przybliżenia dla dużych n', text: fmtP(kolmogorovAsymptoticSf(Math.sqrt(n) * sc.d)) },
      { label: `granica ${fmtPct(ALPHA)} dla ${fmtInt(n)} (${crit.exact ? 'dokładnie' : 'przybliżenie'})`, text: fmtFixed(crit.d, 3), value: crit.d },
    ];
    if (st.s.fit) out.push({ label: 'średnia krzywej (z danych)', text: `${fmtNum(m, 1)} s` });
    if (st.worlds) {
      const w = st.worlds;
      out.push(
        { label: `alarmy KS z tablicy (${fmtInt(w.done)} meczów z prawdziwego mechanizmu)`, text: fmtPct(w.alarms / Math.max(1, w.done), 1), value: w.alarms / Math.max(1, w.done), strong: true },
        { label: `wartość p z symulacji (${fmtInt(w.done)} meczów ze specyfikacji${st.s.fit ? ', dopasowanie w każdym' : ''})`, text: fmtP((w.above + 1) / (w.done + 1)) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'mecze',
      label: `${fmtInt(WORLDS)} meczów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const s = st.s;
        const n = st.gaps.length;
        const crit = critical(n).d;
        const dObs = scan(st.gaps, curveMean(s, st.gaps)).d;
        const buf = new Float64Array(n);
        let w: Worlds = { done: 0, alarms: 0, above: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const g = Float64Array.from(drawGaps(rng, n, s.mech, s.round)).sort();
          const alarm = dSorted(g, curveMean(s, g)) >= crit - 1e-12;
          for (let k = 0; k < n; k++) buf[k] = -s.specMean * Math.log(1 - rng.float());
          buf.sort();
          const above = dSorted(buf, s.fit ? mean(buf) : s.specMean) >= dObs - 1e-12;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0), above: w.above + (above ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
