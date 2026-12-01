/**
 * Lekcja 8.H8 — piaskownica: prawdziwa scena 3D (obracaj ją myszą) z nowo wylosowanymi kierunkami.
 * Suwaki: liczba graczy, skupienie, kierunek tablicy w pionie, układ, próbek na gracza; przełączniki: tylko kąt poziomy (2D)
 * i podwojenie kątów (dane osiowe). Akcje: losowe zestawy (świat bez efektu) i światy (odsetek alarmów).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import {
  ALPHA, BOARD, CRITICAL, KAPPA_DATA, RANDOM_SETS, SAMPLE_GAP_S, STREAM_SANDBOX, STREAM_SANDBOX_SETS, TRAP1_WORLD, TRAP2_KAPPA, TRAP2_MAX, countFront, drawWorld, randomRbar, summarize, summarizeFlat,
  type Flat, type Layout, type Summary, type Vec, type WorldSpec,
} from './model';
import { dirText, sandboxActors, sandboxCamera } from './scene';

const WORLDS = 100;

interface Sets {
  done: number;
  target: number;
  atLeast: number;
  sum: number;
}
interface Worlds {
  done: number;
  target: number;
  rayleigh: number;
  flat: number;
}
interface State {
  spec: WorldSpec;
  double: boolean;
  flatOn: boolean;
  vs: Vec[];
  s: Summary;
  flat: Flat;
  sets: Sets | null;
  worlds: Worlds | null;
}

const specOf = (p: Record<string, unknown>): WorldSpec => ({
  players: Number(p.n),
  perPlayer: Number(p.k),
  kappa: Number(p.kappa),
  boardPitch: Number(p.pitch),
  layout: p.layout as Layout,
});
const vec3 = (v: readonly number[]): string => `(${v.map((x) => fmtFixed(x, 2)).join('; ')})`;

export const sandbox: Demo<State> = {
  intro: `Kierunki są losowane od nowa z mechanizmu lekcji (ustawienia domyślne: słabe skupienie wokół tablicy), więc liczby różnią się od tych z kroków. Obróć scenę myszą: szary znacznik to tablica, fioletowa strzałka to wypadkowa skrócona do R̄. Puść „${fmtInt(RANDOM_SETS)} losowych zestawów”, żeby zobaczyć świat bez efektu dla tej liczby kierunków. Żeby zobaczyć pułapkę 1, ustaw układ „dwa przeciwne zwroty” i skupienie ${fmtFixed(TRAP1_WORLD.kappa, 2)}, a potem włącz „podwój kąty”. Żeby zobaczyć pułapkę 2, ustaw układ „jeden zwrot”, liczbę graczy ${fmtInt(TRAP2_MAX)} i skupienie ${fmtFixed(TRAP2_KAPPA, 2)}. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba graczy', kind: 'slider', default: 30, min: 5, max: 2000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'kappa', label: 'skupienie (suwak)', kind: 'slider', default: KAPPA_DATA, min: 0, max: 10, step: 0.01, format: (v) => fmtFixed(v, 2), help: '0 — kierunki całkiem losowe; im więcej, tym ciaśniej wokół kierunku tablicy.' },
    { id: 'pitch', label: 'kierunek tablicy w pionie', kind: 'slider', default: BOARD.pitch, min: -30, max: 60, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'layout', label: 'układ', kind: 'choice', default: 'jeden', options: [{ value: 'jeden', label: 'jeden zwrot' }, { value: 'dwa', label: 'dwa przeciwne zwroty' }, { value: 'pas', label: 'pas wokół horyzontu' }] },
    { id: 'k', label: 'próbek na gracza', kind: 'slider', default: 1, min: 1, max: 15, step: 1, format: (v) => fmtInt(v), help: `Kolejne próbki tego samego gracza (co ${fmtFixed(SAMPLE_GAP_S, 1)} s) są prawie tym samym kierunkiem, a test liczy je jak osobnych graczy.` },
    { id: 'flat', label: 'tylko kąt poziomy (2D)', kind: 'toggle', default: false },
    { id: 'double', label: 'podwój kąty (dane osiowe)', kind: 'toggle', default: false, help: 'Liczy wersję 2D z kątami poziomymi pomnożonymi przez 2: kierunek i jego przeciwieństwo liczą się jako to samo.' },
  ],
  init: (env) => {
    const spec = specOf(env.params);
    const vs = drawWorld(spec, env.rng(STREAM_SANDBOX));
    const double = env.params.double === true;
    return { spec, double, flatOn: env.params.flat === true || double, vs, s: summarize(vs), flat: summarizeFlat(vs, double), sets: null, worlds: null };
  },
  view: (st) => ({
    camera: sandboxCamera(),
    actors: sandboxActors({ vs: st.vs, s: st.s, boardPitch: st.spec.boardPitch, flat: st.flatOn ? { yaw: st.flat.yaw / (st.double ? 2 : 1), rbar: st.flat.rbar } : null }),
    caption: st.vs.length > 150 ? `Kierunki w 3D (pokazano pierwsze 150 z ${fmtInt(st.vs.length)}); szary znacznik to tablica, fioletowa strzałka to wypadkowa skrócona do R̄.` : 'Kierunki w 3D: niebieskie strzałki to gracze, szary znacznik to tablica, fioletowa strzałka to wypadkowa skrócona do R̄.',
  }),
  readouts: (st) => {
    const { s, flat } = st;
    const n = st.vs.length;
    const out: Readout[] = [];
    if (st.spec.perPlayer > 1) out.push({ label: 'kierunków w teście', text: `${fmtInt(st.spec.players)} graczy × ${fmtInt(st.spec.perPlayer)} próbek = ${fmtInt(n)}` });
    out.push(
      { label: 'suma strzałek (w prawo; w górę; do widza)', text: vec3(s.sum) },
      { label: 'długość sumy', text: fmtFixed(s.length, 2), value: s.length },
      { label: 'R̄', text: fmtFixed(s.rbar, 3), value: s.rbar, strong: true },
      { label: 'średni kierunek', text: Number.isNaN(s.yaw) ? 'brak (strzałki się znoszą)' : dirText(s.yaw, s.pitch) },
      { label: 'miara = 3 × liczba kierunków × R̄²', text: fmtFixed(s.stat, 2), value: s.stat },
      { label: 'wartość p (3D)', text: fmtP(s.p), value: s.p, strong: !st.flatOn },
      { label: 'odsetek w przedniej połowie', text: fmtPct(countFront(st.vs) / n, 1), value: countFront(st.vs) / n },
    );
    if (st.flatOn) {
      out.push(
        { label: st.double ? 'R̄ po podwojeniu kątów poziomych (2D)' : 'R̄ z kątów poziomych (2D)', text: fmtFixed(flat.rbar, 3), value: flat.rbar },
        { label: 'Z = liczba kierunków × R̄² (2D)', text: fmtFixed(flat.z, 2), value: flat.z },
        { label: st.double ? 'wartość p po podwojeniu kątów (2D)' : 'wartość p (2D)', text: fmtP(flat.p), value: flat.p, strong: true },
      );
    }
    if (st.sets) {
      const w = st.sets;
      out.push(
        { label: `losowych zestawów z R̄ co najmniej ${fmtFixed(s.rbar, 3)}`, text: `${fmtInt(w.atLeast)} z ${fmtInt(w.done)}`, value: w.atLeast / Math.max(1, w.done) },
        { label: `średnie R̄ losowych zestawów (${fmtInt(n)} kierunków)`, text: fmtFixed(w.sum / Math.max(1, w.done), 3), value: w.sum / Math.max(1, w.done) },
      );
    }
    if (st.worlds) {
      const w = st.worlds;
      out.push(
        { label: `światy z p < ${fmtFixed(ALPHA, 2)}: test Rayleigha (3D)`, text: `${fmtPct(w.rayleigh / Math.max(1, w.done), 0)} z ${fmtInt(w.done)}`, value: w.rayleigh / Math.max(1, w.done) },
        { label: `światy z p < ${fmtFixed(ALPHA, 2)}: wersja 2D${st.double ? ' z podwojonymi kątami' : ''}`, text: `${fmtPct(w.flat / Math.max(1, w.done), 0)} z ${fmtInt(w.done)}`, value: w.flat / Math.max(1, w.done) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'zestawy',
      label: `${fmtInt(RANDOM_SETS)} losowych zestawów`,
      run: function* (st, env) {
        const n = st.vs.length;
        const target = Math.min(RANDOM_SETS, Math.max(50, Math.floor(2_000_000 / n)));
        const chunk = Math.max(1, Math.floor(200_000 / n));
        const rng = env.rng(STREAM_SANDBOX_SETS);
        const sets: Sets = { done: 0, target, atLeast: 0, sum: 0 };
        let cur = sets;
        for (let i = 0; i < target; i++) {
          const r = randomRbar(rng, n);
          cur = { ...cur, done: cur.done + 1, atLeast: cur.atLeast + (r >= st.s.rbar ? 1 : 0), sum: cur.sum + r };
          if ((i + 1) % chunk === 0 && i + 1 < target) yield { ...st, sets: cur };
        }
        return { ...st, sets: cur };
      },
      progress: (st) => (st.sets ? st.sets.done / st.sets.target : 0),
    },
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const target = Math.min(WORLDS, Math.max(20, Math.floor(300_000 / st.vs.length)));
        const chunk = Math.max(1, Math.floor(target / 10));
        const rng = env.rng(STREAM_SANDBOX_SETS + 1);
        let cur: Worlds = { done: 0, target, rayleigh: 0, flat: 0 };
        for (let i = 0; i < target; i++) {
          const vs = drawWorld(st.spec, rng);
          cur = { ...cur, done: cur.done + 1, rayleigh: cur.rayleigh + (summarize(vs).stat > CRITICAL ? 1 : 0), flat: cur.flat + (summarizeFlat(vs, st.double).p < ALPHA ? 1 : 0) };
          if ((i + 1) % chunk === 0 && i + 1 < target) yield { ...st, worlds: cur };
        }
        return { ...st, worlds: cur };
      },
      progress: (st) => (st.worlds ? st.worlds.done / st.worlds.target : 0),
    },
  ],
};
