/**
 * Lekcja 8.I2 — piaskownica: dwie kohorty z generatora (te same co w karcie przy ustawieniach domyślnych),
 * log-rank, stosunki O/E, krzywe w dniu 7 i 14, porównanie arkuszem; akcja „200 światów” — odsetek alarmów obu metod.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout } from '../../engine/types';
import {
  ALPHA, BUILD_A, BUILD_B, CROSS_DAYS, DAY, DAY2, EARLY, N_COHORT, RISK_B, STREAM_COHORT, STREAM_SANDBOX_WORLDS, WINDOW_A, WINDOW_B,
  drawGroup, lrPair, observeGroup, oeRatios, sheetCompare, twoSidedP, type Hazard, type Survival,
} from './model';
import { kmPanel, survText } from './scene';
import type { Env } from '../../engine/types';

/** Krótki odczyt na scenie: odsetek albo „—”, gdy grupa nie jest obserwowana tak długo. */
const survShort = (g: Survival, day: number): string => (survText(g, day, '').startsWith('—') ? '—' : survText(g, day, ''));

export const SANDBOX_N = [8, 25, 50, 200, 1000];
export const SANDBOX_WORLDS = 200;

interface Box {
  a: Survival;
  b: Survival;
  worlds: { done: number; lr: number; sheet: number } | null;
}
interface Setup {
  n: number;
  hzA: Hazard;
  hzB: Hazard;
  windowB: number;
}
function setupOf(env: Env): Setup {
  const p = env.params;
  return {
    n: Number(p.n),
    hzA: { mult: Number(p.holiday), cross: null },
    hzB: { mult: Number(p.risk), cross: Number(p.cross) === 1 ? Number(p.m) : null },
    windowB: Number(p.windowB),
  };
}
function world(rng: ReturnType<Env['rng']>, s: Setup): { a: Survival; b: Survival } {
  const ra = drawGroup(rng, s.n);
  const rb = drawGroup(rng, s.n);
  return { a: observeGroup(ra, WINDOW_A, s.hzA), b: observeGroup(rb, s.windowB, s.hzB) };
}

const CAM = flatCamera(14, 9, [0, 0.3, 0]);
const BAND = { x0: -6.2, x1: 6.4, y0: -3.6, y1: 3.4 };

export const sandbox: Demo<Box> = {
  params: [
    { id: 'n', label: 'Graczy na grupę', kind: 'slider', default: N_COHORT, values: SANDBOX_N, format: (v) => fmtInt(v) },
    { id: 'risk', label: `Mnożnik ryzyka w ${BUILD_B}`, kind: 'slider', default: RISK_B, min: 0.4, max: 1.5, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}` },
    { id: 'windowB', label: `Okno obserwacji ${BUILD_B} (dni)`, kind: 'slider', default: WINDOW_B, min: 10, max: 40, step: 5, format: (v) => fmtInt(v) },
    { id: 'cross', label: 'Krzyżowanie krzywych', kind: 'toggle', default: false, help: `Przez pierwsze ${fmtInt(CROSS_DAYS)} dni ryzyko ${BUILD_B} × ${fmtNum(EARLY)}, potem × późny mnożnik.` },
    { id: 'm', label: 'Późny mnożnik (przy krzyżowaniu)', kind: 'slider', default: 1.6, min: 1, max: 2.5, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}` },
    { id: 'holiday', label: `Święta w kohorcie ${BUILD_A} (mnożnik ryzyka)`, kind: 'slider', default: 1, min: 1, max: 1.5, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}` },
    { id: 'sheet', label: 'Porównaj arkuszem', kind: 'toggle', default: false },
  ],
  init: (env) => ({ ...world(env.rng(STREAM_COHORT), setupOf(env)), worlds: null }),
  view: (s, env) => {
    const panel = kmPanel('pias-km', [{ key: 'kmA', s: s.a, color: 'blue' }, { key: 'kmB', s: s.b, color: 'orange' }], BAND, WINDOW_A, { mark: DAY });
    const labels: LabelItem[] = [
      { key: 'a', pos: [BAND.x0 + 1.5, BAND.y1 + 0.5, 0], text: `${BUILD_A}: ${survShort(s.a, DAY)} w dniu ${fmtInt(DAY)}`, style: 'normal', color: 'blue', anchor: 'left' },
      { key: 'b', pos: [BAND.x0 + 7.4, BAND.y1 + 0.5, 0], text: `${BUILD_B}: ${survShort(s.b, DAY)} w dniu ${fmtInt(DAY)}`, style: 'normal', color: 'orange', anchor: 'left' },
    ];
    if (Number(env.params.sheet) === 1) {
      const sh = sheetCompare(s.a, s.b);
      labels.push({ key: 'sh', pos: [BAND.x0 + 1.5, BAND.y1 + 1.2, 0], text: `arkusz: odeszło ${fmtPct(sh.leftA, 1)} i ${fmtPct(sh.leftB, 1)}`, style: 'muted', anchor: 'left' });
    }
    return { camera: CAM, actors: [...panel.actors, { kind: 'labels', id: 'pias-podpisy', items: labels }], caption: `Krzywe Kaplana–Meiera obu kohort; przerywana kreska — dzień ${fmtInt(DAY)}.` };
  },
  readouts: (s, env) => {
    const lr = lrPair(s.a, s.b);
    const oe = oeRatios(s.a, s.b);
    const p = twoSidedP(lr.z);
    const out: Readout[] = [
      { label: `${BUILD_A}: zaobserwowane / oczekiwane`, text: `${fmtInt(oe.oA)} / ${fmtFixed(oe.eA, 3)}` },
      { label: `${BUILD_B}: zaobserwowane / oczekiwane`, text: `${fmtInt(oe.oB)} / ${fmtFixed(oe.eB, 3)}` },
      { label: 'z', text: fmtFixed(lr.z, 2), value: lr.z, strong: true },
      { label: 'wartość p', text: fmtP(p), value: p, strong: true },
      { label: 'stosunki O/E', text: `${fmtFixed(oe.ratioA, 2)} i ${fmtFixed(oe.ratioB, 2)}` },
      { label: `przetrwanie w dniu ${fmtInt(DAY)}`, text: `${survText(s.a, DAY, BUILD_A)} i ${survText(s.b, DAY, BUILD_B)}` },
      { label: `przetrwanie w dniu ${fmtInt(DAY2)}`, text: `${survText(s.a, DAY2, BUILD_A)} i ${survText(s.b, DAY2, BUILD_B)}` },
    ];
    if (Number(env.params.sheet) === 1) {
      const sh = sheetCompare(s.a, s.b);
      out.push({ label: 'arkusz: odeszło', text: `${fmtPct(sh.leftA, 1)} i ${fmtPct(sh.leftB, 1)}` }, { label: 'arkusz: p testu dwóch odsetków', text: fmtP(sh.p) });
    }
    if (s.worlds) {
      const w = s.worlds;
      out.push(
        { label: `alarmy log-rank (${fmtInt(w.done)} światów)`, text: fmtPct(w.lr / w.done, 1), value: w.lr / w.done },
        { label: `alarmy arkusza (${fmtInt(w.done)} światów)`, text: fmtPct(w.sheet / w.done, 1), value: w.sheet / w.done },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SANDBOX_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const set = setupOf(env);
        let cur: Box = { ...s, worlds: { done: 0, lr: 0, sheet: 0 } };
        for (let k = 0; k < SANDBOX_WORLDS; k++) {
          const w = world(rng, set);
          const prev = cur.worlds!;
          cur = {
            ...cur,
            worlds: {
              done: prev.done + 1,
              lr: prev.lr + (twoSidedP(lrPair(w.a, w.b).z) < ALPHA ? 1 : 0),
              sheet: prev.sheet + (sheetCompare(w.a, w.b).p < ALPHA ? 1 : 0),
            },
          };
          if ((k + 1) % 20 === 0 && k + 1 < SANDBOX_WORLDS) yield cur;
        }
        return cur;
      },
      progress: (s) => (s.worlds ? s.worlds.done / SANDBOX_WORLDS : 0),
    },
  ],
  intro: `Ustawienia domyślne dają te same kohorty co karta. Zmieniaj liczbę graczy, mnożnik ryzyka i okno ${BUILD_B}; włącz „Porównaj arkuszem” i porównaj, jak odsetek odeszłych reaguje na okno, a krzywe nie. Akcja „${fmtInt(SANDBOX_WORLDS)} światów” losuje nowe kohorty i liczy, jak często każda metoda alarmuje (p < ${fmtFixed(ALPHA, 2)}).`,
};
