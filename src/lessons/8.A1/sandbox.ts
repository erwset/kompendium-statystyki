/**
 * Lekcja 8.A1 — piaskownica: średnia próby, liczba sesji, znane odchylenie, wartość odniesienia i strona testu;
 * błąd standardowy, z, p, przedział i d Cohena na żywo (z podstawieniem), akcja „1 000 światów bez efektu”.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { formula, term } from '../../engine/testCard';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import { ALPHA, LEVEL, REFERENCE_MS, SIGMA, STREAM_SANDBOX, N, Z_CI_SHOWN, Z_ONE, Z_SPAN, Z_TWO, meanOf, SESSIONS, zFromSummary, type ZSummary } from './model';
import { FLAT_CAM, Z_BIN_COUNT, zScene } from './scene';

const WORLDS = 1000;
const CHUNK = 50;

interface Settings {
  mean: number;
  n: number;
  sigma: number;
  ref: number;
  oneSided: boolean;
}

interface Worlds {
  done: number;
  alarms: number;
  bins: number[];
}

interface SandboxState {
  s: Settings;
  r: ZSummary;
  worlds: Worlds | null;
}

const tenth = (v: number): number => Math.round(v * 10) / 10;

function settings(env: Env): Settings {
  const p = env.params;
  return { mean: tenth(Number(p.mean)), n: Math.round(Number(p.n)), sigma: tenth(Number(p.sigma)), ref: tenth(Number(p.ref)), oneSided: p.strona === true };
}

const summaryOf = (s: Settings): ZSummary => zFromSummary(s.mean, s.n, s.sigma, s.ref, s.oneSided, true);

export const sandbox: Demo<SandboxState> = {
  intro: `Zmieniaj średnią, liczbę sesji, znane odchylenie, wartość odniesienia i stronę testu. Ustawienia domyślne to dane lekcji (${fmtInt(N)} sesji). Akcja „${fmtInt(WORLDS)} światów” losuje światy bez efektu z odchyleniem z suwaka i liczy, ile razy test zaalarmował.`,
  params: [
    { id: 'mean', label: 'średnia próby (ms)', kind: 'slider', default: tenth(meanOf(SESSIONS)), min: 11, max: 15, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, min: 2, max: 100, step: 1, format: (v) => fmtInt(v) },
    { id: 'sigma', label: 'znane odchylenie (ms)', kind: 'slider', default: SIGMA, min: 0.5, max: 4, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'ref', label: 'wartość odniesienia (ms)', kind: 'slider', default: REFERENCE_MS, min: 10, max: 15, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'strona', label: 'test jednostronny (tylko: czy zwolnił)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, r: summaryOf(s), worlds: null };
  },
  view: (st) => ({
    camera: FLAT_CAM,
    actors: zScene({ z: st.r.z, oneSided: st.s.oneSided, p: st.r.p, worlds: st.worlds }),
    caption: `Dzwon standardowy: pole ${st.s.oneSided ? 'ogona po prawej' : 'obu ogonów'} za wynikiem to wartość p.`,
  }),
  formulas: (st): LiveFormula[] => {
    const { s, r } = st;
    return [
      formula(term('błąd standardowy', r.se, 4, 'szum'), [term('znane odchylenie', s.sigma, 1), '/', term('pierwiastek z liczby sesji', r.root, 4)]),
      formula(term('z', r.z, 2, 'z'), [term('różnica od normy', r.diff, 1, 'sygnal'), '/', term('błąd standardowy', r.se, 4, 'szum')]),
      formula({ ...term('wartość p', r.p, 3, 'p'), text: fmtP(r.p) }, [{ ...term(s.oneSided ? 'pole dzwonu za z po prawej' : 'pole obu ogonów dzwonu za |z|', r.p, 3, 'ogon'), text: fmtP(r.p) }], s.oneSided ? 'Jednostronnie: szansa dzwonu powyżej z.' : 'Dwustronnie: dwa ogony, czyli 2 × szansa dzwonu powyżej |z|.'),
      formula(term('margines', r.margin, 3), [term('mnożnik przedziału', Z_CI_SHOWN, 2), '×', term('błąd standardowy', r.se, 4, 'szum')]),
      formula(term('dolny koniec przedziału', r.lo, 2, 'przedzial'), [term('średnia', s.mean, 1, 'srednia'), '−', term('margines', r.margin, 3)]),
      formula(term('górny koniec przedziału', r.hi, 2, 'przedzial'), [term('średnia', s.mean, 1, 'srednia'), '+', term('margines', r.margin, 3)]),
      formula(term('d Cohena', r.d, 2), [term('różnica od normy', r.diff, 1, 'sygnal'), '/', term('znane odchylenie', s.sigma, 1)]),
    ];
  },
  readouts: (st): Readout[] => {
    const { s, r, worlds } = st;
    const out: Readout[] = [
      { label: 'błąd standardowy', text: `${fmtFixed(r.se, 4)} ms`, value: r.se, tag: 'szum' },
      { label: 'różnica od normy', text: `${fmtSigned(r.diff, 1)} ms`, value: r.diff, tag: 'sygnal' },
      { label: 'z', text: fmtFixed(r.z, 2), value: r.z, tag: 'z', strong: true },
      { label: `wartość p (${s.oneSided ? 'jednostronnie' : 'dwustronnie'})`, text: fmtP(r.p), value: r.p, tag: 'p', strong: true },
      { label: `granica odrzucenia (poziom ${fmtPct(ALPHA)})`, text: fmtFixed(s.oneSided ? Z_ONE : Z_TWO, 2), value: s.oneSided ? Z_ONE : Z_TWO },
      { label: `przedział ${fmtPct(LEVEL)} średniej`, text: `${fmtFixed(r.lo, 2)} … ${fmtFixed(r.hi, 2)} ms` },
      { label: 'd Cohena', text: fmtFixed(r.d, 2), value: r.d },
    ];
    if (worlds) out.push({ label: `alarmy w ${fmtInt(worlds.done)} światach bez efektu`, text: fmtPct(worlds.alarms / Math.max(1, worlds.done), 1), value: worlds.alarms / Math.max(1, worlds.done), strong: true }, { label: 'tyle zakłada poziom istotności', text: fmtPct(ALPHA), value: ALPHA });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX);
        const { s } = st;
        const se = s.sigma / Math.sqrt(s.n);
        const binW = (2 * Z_SPAN) / Z_BIN_COUNT;
        const bins = new Array<number>(Z_BIN_COUNT).fill(0);
        let alarms = 0;
        for (let i = 0; i < WORLDS; i++) {
          let sum = 0;
          for (let k = 0; k < s.n; k++) sum += rng.normal(s.ref, s.sigma);
          const z = (sum / s.n - s.ref) / se;
          if (s.oneSided ? z >= Z_ONE : Math.abs(z) >= Z_TWO) alarms++;
          const b = Math.floor((z + Z_SPAN) / binW);
          if (b >= 0 && b < Z_BIN_COUNT) bins[b]++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: { done: i + 1, alarms, bins: [...bins] } };
        }
        return { ...st, worlds: { done: WORLDS, alarms, bins } };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
