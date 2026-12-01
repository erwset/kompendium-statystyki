/**
 * Lekcja 12.5 — piaskownica: dwa zapisy tej samej sesji z dowolnymi krokami, wspólny krok, okno krętości,
 * próg postoju, chód; akcja „200 sesji” (średnie miar); Fréchet i DTW po przepróbkowaniu.
 */
import { fmtFixed, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import type { Demo, OverlaySpec, ParamDef, Readout } from '../../engine/types';
import type { Track, TrueTrajectory } from '../../world';
import {
  CHUNK, COMMON_STEPS, DIGITS, MANY, PAUSE, STEPS, STEP_A, STEP_B, STOP_THR, WALK, WINDOW,
  meanRows, measuresOf, recordOf, resampled, sessionRows, similarity, trajectoryFor, type Cfg, type Measures, type Row,
} from './model';
import { stationScene } from './scene';

const sec = (h: number): string => `${fmtNum(h)} s`;
/** Fréchet i DTW liczymy na trasach co najmniej co 1 s (≤ 600 punktów: tablica 600 × 600). */
const SIM_MIN = 1;
const simStep = (common: number): number => Math.max(common, SIM_MIN);
const options = (vs: readonly number[]) => vs.map((v) => ({ value: String(v), label: sec(v) }));

export interface SandboxState {
  traj: TrueTrajectory;
  cfg: Cfg; win: number; thr: number; hA: number; hB: number; common: number | null;
  A: Track; B: Track; mA: Measures; mB: Measures;
  Ar: Track | null; Br: Track | null; mAr: Measures | null; mBr: Measures | null;
  sim: { frechet: number; dtw: number } | null;
  many: { done: number; a: Row[]; b: Row[] } | null;
}

const params: ParamDef[] = [
  { id: 'krokA', label: 'Krok zapisu A', kind: 'slider', default: STEP_A, values: [...STEPS], help: 'Zapis A rysujemy na niebiesko.', format: sec },
  { id: 'krokB', label: 'Krok zapisu B', kind: 'slider', default: STEP_B, values: [...STEPS], help: 'Zapis B rysujemy na pomarańczowo.', format: sec },
  { id: 'wspolny', label: 'Wspólny krok', kind: 'choice', default: '0', options: [{ value: '0', label: 'wyłączony' }, ...options(COMMON_STEPS)], help: 'Oba zapisy przepróbkowane do tego kroku.' },
  { id: 'okno', label: 'Okno krętości', kind: 'slider', default: WINDOW, min: 2, max: 60, step: 1, format: sec },
  { id: 'prog', label: 'Próg postoju', kind: 'slider', default: STOP_THR, min: 0.05, max: 0.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} m/s` },
  { id: 'chod', label: 'Prędkość chodu', kind: 'slider', default: WALK, min: 0.8, max: 3, step: 0.1, format: (v) => `${fmtFixed(v, 1)} m/s` },
  { id: 'szansa', label: 'Szansa postoju', kind: 'slider', default: PAUSE, min: 0, max: 0.6, step: 0.05, format: (v) => fmtFixed(v, 2) },
  { id: 'zgory', label: 'Widok z góry', kind: 'toggle', default: false },
];

function init(env: Parameters<Demo<SandboxState>['init']>[0]): SandboxState {
  const p = env.params;
  const cfg: Cfg = { walk: Number(p.chod ?? WALK), pause: Number(p.szansa ?? PAUSE) };
  const win = Number(p.okno ?? WINDOW), thr = Number(p.prog ?? STOP_THR), hA = Number(p.krokA ?? STEP_A), hB = Number(p.krokB ?? STEP_B);
  const c = Number(p.wspolny ?? 0), common = c > 0 ? c : null;
  const traj = trajectoryFor(env.seed, cfg), A = recordOf(traj, hA), B = recordOf(traj, hB);
  const Ar = common ? resampled(A, common) : null, Br = common ? resampled(B, common) : null;
  return {
    traj, cfg, win, thr, hA, hB, common, A, B, mA: measuresOf(A, win, thr), mB: measuresOf(B, win, thr),
    Ar, Br, mAr: Ar ? measuresOf(Ar, win, thr) : null, mBr: Br ? measuresOf(Br, win, thr) : null,
    sim: common ? similarity(common >= SIM_MIN ? Ar! : resampled(A, SIM_MIN), common >= SIM_MIN ? Br! : resampled(B, SIM_MIN)) : null, many: null,
  };
}

const KEYS: Array<{ k: keyof Row & keyof Measures; label: string; d: number; unit: string }> = [
  { k: 'L', label: 'droga', d: DIGITS.L, unit: ' m' },
  { k: 'V', label: 'prędkość', d: DIGITS.V, unit: ' m/s' },
  { k: 'T', label: 'krętość', d: DIGITS.T, unit: '' },
  { k: 'S', label: 'postój', d: DIGITS.S, unit: ' s' },
];
const val = (x: number, d: number, unit: string): string => (Number.isFinite(x) ? `${fmtFixed(x, d)}${unit}` : NO_VALUE);
const ratio = (a: number, b: number): string => (Number.isFinite(a) && Number.isFinite(b) && a > 0 ? `× ${fmtFixed(b / a, 3)}` : NO_VALUE);

function readouts(s: SandboxState): Readout[] {
  const out: Readout[] = KEYS.map(({ k, label, d, unit }) => ({ label: `${label}: A · B · B / A`, text: `${val(s.mA[k], d, unit)} · ${val(s.mB[k], d, unit)} · ${ratio(s.mA[k], s.mB[k])}`, tag: 'zapis' }));
  if (s.mAr && s.mBr && s.common) {
    const ar = s.mAr, br = s.mBr;
    out.push(...KEYS.map(({ k, label, d, unit }) => ({ label: `${label} po przepróbkowaniu do ${sec(s.common!)}`, text: `${val(ar[k], d, unit)} · ${val(br[k], d, unit)} · ${ratio(ar[k], br[k])}`, tag: 'wynik', strong: k === 'L' })));
  } else out.push({ label: 'po przepróbkowaniu', text: 'ustaw „Wspólny krok”' });
  if (s.sim) out.push(
    { label: `Fréchet A–B (oba co ${sec(simStep(s.common!))})`, text: `${fmtFixed(s.sim.frechet, 2)} m`, value: s.sim.frechet, tag: 'wynik' },
    { label: `DTW A–B, średnio na parę (oba co ${sec(simStep(s.common!))})`, text: `${fmtFixed(s.sim.dtw, 2)} m`, value: s.sim.dtw, tag: 'wynik' },
  );
  const coarse = Math.max(s.hA, s.hB);
  if (s.common && s.common < coarse) out.push({ label: 'uwaga', text: `wspólny krok ${sec(s.common)} jest gęstszy niż zapis co ${sec(coarse)}: punkty pośrednie to interpolacja, nie dane`, strong: true });
  const step = s.common ?? coarse;
  if (step >= s.win / 2) out.push({ label: 'uwaga', text: `w oknie ${sec(s.win)} mieszczą się najwyżej 2 próbki przy kroku ${sec(step)}: w tym zapisie okno ma najwyżej jeden odcinek prosty, więc jego krętość zawsze wynosi 1`, strong: true });
  const tA = s.mA.T, tB = s.mB.T;
  if (!s.common && s.hB > s.hA && Number.isFinite(tA) && Number.isFinite(tB) && Math.round(tB * 100) > Math.round(tA * 100)) out.push({ label: 'uwaga', text: 'krętość B wyższa niż A: średnią z okien ciągnie pojedyncze okno z przemieszczeniem bliskim zera (jak w pułapce „Krętość całej sesji”)', strong: true });
  return out;
}

function manyTable(s: SandboxState): OverlaySpec | undefined {
  if (!s.many || s.many.done === 0) return undefined;
  const a = meanRows(s.many.a), b = meanRows(s.many.b);
  const c = (r: Row) => [fmtFixed(r.L, DIGITS.L), fmtFixed(r.V, DIGITS.V), fmtFixed(r.T, DIGITS.T), fmtFixed(r.S, DIGITS.S), fmtFixed(r.A, DIGITS.A), fmtFixed(r.D, DIGITS.D)].map((text) => ({ text }));
  const rat = [a.L, a.V, a.T, a.S, a.A, a.D].map((x, i) => [b.L, b.V, b.T, b.S, b.A, b.D][i] / x).map((v) => ({ text: Number.isFinite(v) ? fmtFixed(v, 3) : NO_VALUE, strong: true }));
  const tail = s.common ? `, miary trasy po przepróbkowaniu do ${sec(s.common)}` : '';
  return {
    kind: 'table', id: 'wiele', placement: 'bottom', title: `Średnie z ${fmtInt(s.many.done)} sesji${s.many.done < MANY ? ` (liczę do ${fmtInt(MANY)})` : ''}${tail}`,
    columns: ['zapis', 'droga [m]', 'prędkość [m/s]', 'krętość', 'postój [s]', 'w Arenie [s]', 'przemieszczenie [m]'],
    rows: [{ header: `A, co ${sec(s.hA)}`, cells: c(a) }, { header: `B, co ${sec(s.hB)}`, cells: c(b) }, { header: 'B / A', cells: rat }],
  };
}

export const sandbox: Demo<SandboxState> = {
  params,
  init,
  view: (s, env) => {
    const recs = s.common && s.Ar && s.Br
      ? [{ track: s.Ar, color: 'blue' as const, id: 'a' }, { track: s.Br, color: 'orange' as const, id: 'b' }]
      : [{ track: s.A, color: 'blue' as const, id: 'a' }, { track: s.B, color: 'orange' as const, id: 'b' }];
    const what = s.common ? `oba po przepróbkowaniu do ${sec(s.common)}` : 'surowe zapisy';
    return stationScene({ truth: s.traj, records: recs, table: manyTable(s) }, `Niebieskie: zapis A co ${sec(s.hA)}; pomarańczowe: zapis B co ${sec(s.hB)} (${what}).`, env.params.zgory === true);
  },
  readouts,
  actions: [{
    id: 'wiele', label: `${fmtInt(MANY)} sesji`,
    *run(s) {
      let st: SandboxState = { ...s, many: { done: 0, a: [], b: [] } };
      for (let from = 1; from <= MANY; from += CHUNK) {
        const a = [...st.many!.a], b = [...st.many!.b];
        for (let seed = from; seed < from + CHUNK && seed <= MANY; seed++) {
          const [ra, rb] = sessionRows(seed, [s.hA, s.hB], s.cfg, s.win, s.thr, s.common); // stały zestaw sesji 1–200, jak kotwice lekcji
          a.push(ra); b.push(rb);
        }
        st = { ...st, many: { done: a.length, a, b } };
        if (a.length < MANY) yield st;
      }
      return st;
    },
    progress: (s) => (s.many ? s.many.done / MANY : 0),
  }],
  intro: `Dwa zapisy tej samej sesji: A (niebieski) i B (pomarańczowy). Zmieniaj kroki zapisu i patrz na ilorazy B / A. Ustaw „Wspólny krok” na rzadszy z dwóch kroków: ilorazy wracają do 1, a Fréchet i DTW między A i B spadają prawie do zera, bo to ta sama trasa. Sprawdź też: przy szybszym chodzie ta sama zmiana kroku zabiera więcej drogi, a przy oknie krętości ${sec(2)} zapis co ${sec(1)} daje krętość dokładnie 1: w oknie mieszczą się tylko dwie próbki, czyli jeden odcinek prosty. Przy kroku ${sec(0.05)} rysujemy samą linię, bez kulek. Akcja „${fmtInt(MANY)} sesji” liczy średnie przy obecnych ustawieniach.`,
};
