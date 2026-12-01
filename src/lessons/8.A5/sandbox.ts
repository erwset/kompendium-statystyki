/**
 * Lekcja 8.A5 — piaskownica: liczba wejść, liczba przycięć, wartość odniesienia, strona testu i konwencja dwustronna;
 * odczyty: wartość p, przedziały, obszar odrzucenia, rzeczywisty poziom testu i moc (dokładnie, z rachunku);
 * akcja „1 000 serii” losuje serie z prawdziwą szansą z suwaka, także z szansą różną między sesjami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import {
  ALPHA, CROPS, ENTRIES, LEVEL, PER_SESSION, REFERENCE, STREAM_SANDBOX_WORLDS, clusteredCrops, exactCI, pValueOf, regionRuns, rejectChance, rejectRegion, wilsonCI,
  type Side,
} from './model';
import { binomialBars, pct1 } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const BAND = { x0: -8.6, x1: 8.6, y0: -4, y1: 5 };

export const SIDE_LABEL: Record<Side, string> = {
  minlike: 'dwustronnie: słupki nie wyższe',
  double: 'dwustronnie: podwojony ogon',
  less: 'jednostronnie: czy spadła',
};

interface Settings {
  n: number;
  k: number;
  clipped: boolean;
  p0: number;
  pTrue: number;
  perSession: number;
  side: Side;
}

interface SandboxState {
  s: Settings;
  p: number;
  worlds: { done: number; alarms: number } | null;
}

const pctFormat = (v: number): string => fmtPct(v);

function settings(env: Env): Settings {
  const q = env.params;
  const n = Math.max(1, Math.round(Number(q.n)));
  const kRaw = Math.round(Number(q.k));
  const side = (['minlike', 'double', 'less'] as Side[]).includes(q.strona as Side) ? (q.strona as Side) : 'minlike';
  return { n, k: Math.min(kRaw, n), clipped: kRaw > n, p0: Number(q.p0), pTrue: Number(q.prawda), perSession: Number(q.sesja), side };
}

const runsText = (runs: Array<[number, number]>): string =>
  runs.length === 0 ? `brak (żaden wynik nie daje p ≤ ${fmtFixed(ALPHA, 2)})` : runs.map(([a, b]) => (a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`)).join(' i ');

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie te same liczby co w krokach: ${fmtInt(CROPS)} przycięcia na ${fmtInt(ENTRIES)} wejść, wartość odniesienia ${fmtPct(REFERENCE)}. Zmieniaj liczbę wejść i przycięć, wartość odniesienia i stronę testu. Moc i rzeczywisty poziom testu są liczone dokładnie, ze słupków. Akcja „${fmtInt(WORLDS)} serii” losuje serie z prawdziwą szansą z suwaka; „wejść na sesję” powyżej 1 daje każdej sesji własną szansę (słaby sprzęt przycina częściej). Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba wejść', kind: 'slider', default: ENTRIES, min: 5, max: 500, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'k', label: 'liczba przycięć', kind: 'slider', default: CROPS, min: 0, max: 500, step: 1, format: (v) => fmtInt(v), help: 'Nie więcej niż liczba wejść (większa wartość jest przycinana).' },
    { id: 'p0', label: 'wartość odniesienia', kind: 'slider', default: REFERENCE, min: 0.01, max: 0.6, step: 0.01, format: pctFormat },
    { id: 'prawda', label: 'prawdziwa szansa (moc i symulacja)', kind: 'slider', default: REFERENCE, min: 0.01, max: 0.6, step: 0.01, format: pctFormat },
    { id: 'sesja', label: 'wejść na sesję (symulacja)', kind: 'slider', default: PER_SESSION[0], values: PER_SESSION, format: (v) => fmtInt(v) },
    { id: 'strona', label: 'strona testu', kind: 'choice', default: 'minlike', options: (Object.keys(SIDE_LABEL) as Side[]).map((v) => ({ value: v, label: SIDE_LABEL[v] })) },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, p: pValueOf(s.k, s.n, s.p0, s.side), worlds: null };
  },
  view: (st) => {
    const { s } = st;
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      labels.push({ key: 'worlds', pos: [BAND.x0, BAND.y1 + 1.1, 0], text: `${fmtInt(st.worlds.done)} serii (prawdziwa szansa ${fmtPct(s.pTrue)}): alarm w ${fmtPct(st.worlds.alarms / done, 1)}`, style: 'value', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0.5, 0]),
      actors: [...binomialBars({ n: s.n, p0: s.p0, k: s.k, side: s.side, band: BAND }), { kind: 'labels', id: 'pias-serie', items: labels }],
      caption: `Świat bez efektu przy wartości odniesienia ${fmtPct(s.p0)}; zapalone słupki składają się na wartość p (${SIDE_LABEL[s.side]}).`,
    };
  },
  readouts: (st) => {
    const { s } = st;
    const ex = exactCI(s.k, s.n);
    const wi = wilsonCI(s.k, s.n);
    const alpha = rejectChance(s.n, s.p0, s.p0, s.side);
    const power = rejectChance(s.n, s.p0, s.pTrue, s.side);
    const out: Readout[] = [
      { label: 'przycięcia / wejścia', text: `${fmtInt(s.k)} / ${fmtInt(s.n)} = ${fmtPct(s.k / s.n, 1)}`, value: s.k / s.n },
      { label: 'wartość p', text: fmtP(st.p), value: st.p, strong: true },
      { label: `przedział dokładny ${fmtInt(LEVEL * 100)}%`, text: `${pct1(ex.lower)} … ${pct1(ex.upper)}%` },
      { label: `przedział Wilsona ${fmtInt(LEVEL * 100)}%`, text: `${pct1(wi.lower)} … ${pct1(wi.upper)}%` },
      { label: `obszar odrzucenia (p ≤ ${fmtFixed(ALPHA, 2)})`, text: runsText(regionRuns(rejectRegion(s.n, s.p0, s.side))) },
      { label: 'rzeczywista szansa fałszywego alarmu', text: fmtPct(alpha, 1), value: alpha },
      { label: `moc przy prawdziwej szansie ${fmtPct(s.pTrue)} (wejścia niezależne)`, text: fmtPct(power, 1), value: power, strong: true },
    ];
    if (s.clipped) out.push({ label: 'uwaga', text: `liczba przycięć przycięta do liczby wejść (${fmtInt(s.n)})` });
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      out.push({ label: `alarmy w seriach (${fmtCount(s.perSession, 'wejście', 'wejścia', 'wejść')} na sesję)`, text: fmtPct(st.worlds.alarms / done, 1), value: st.worlds.alarms / done, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'serie',
      label: `${fmtInt(WORLDS)} serii`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const reg = rejectRegion(st.s.n, st.s.p0, st.s.side);
        let acc = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const c = clusteredCrops(st.s.n, st.s.perSession, st.s.pTrue, rng);
          acc = { done: acc.done + 1, alarms: acc.alarms + (reg[c] ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: acc };
        }
        return { ...st, worlds: acc };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};

