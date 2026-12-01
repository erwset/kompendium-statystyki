/**
 * Lekcja 8.G1 — piaskownica: liczba wejść, szansa przycięcia, lepkość, naprzemienność, zmiana wieczorem;
 * odczyty testu serii na żywo, akcja „1 000 światów” (odsetek alarmów dokładnego testu dwustronnego).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, NO_VALUE } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, Readout, SceneSpec } from '../../engine/types';
import { ALPHA, STREAM_SANDBOX, STREAM_SANDBOX_WORLDS, bellRuns, countRuns, drawEntries, exactP01, exactRuns, longestRun, runMoments, type EntryWorld } from './model';

const WORLDS = 1000;
const CHUNK = 50;
const CAM = flatCamera(23.4, 13, [0, 0, 0]);

export const pp = (v: number): string => fmtCount(v, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

interface SandboxState {
  w: EntryWorld;
  seq: number[];
  /** Lepkość ustawiona suwakiem (w świecie może być podniesiona, zob. minSticky). */
  stickyAsked: number;
  worlds: { done: number; alarms: number } | null;
}

/**
 * Najmniejsza lepkość możliwa przy szansie p: po gładkim wejściu szansa przycięcia p × (1 − lepkość) / (1 − p)
 * nie może przekroczyć 1, więc lepkość ≥ (2p − 1) / p (ma znaczenie tylko dla p > 0,5).
 */
export function minSticky(p: number): number {
  return p > 0.5 ? (2 * p - 1) / p : 0;
}

function worldOf(env: Env): EntryWorld {
  const p = env.params;
  const chance = Number(p.p);
  return { n: Number(p.n), p: chance, sticky: Math.max(Number(p.sticky), minSticky(chance)), alternate: p.alternate === true, d: Number(p.d) / 100 };
}

/** Siatka klocków-wejść (wiersze po kolei, lewo → prawo). */
export function entryGrid(seq: readonly number[], box: { x0: number; x1: number; y1: number; maxCols?: number }, id = 'siatka'): { actor: BlockItem[]; bottom: number; id: string } {
  const cols = Math.min(seq.length, box.maxCols ?? 50);
  const pitch = (box.x1 - box.x0) / Math.max(cols, 1);
  const size = Math.min(pitch * 0.8, 0.8);
  const rows = Math.ceil(seq.length / Math.max(cols, 1));
  const items: BlockItem[] = seq.map((v, i) => ({
    key: `e${i}`,
    pos: [box.x0 + ((i % cols) + 0.5) * pitch, box.y1 - (Math.floor(i / cols) + 0.5) * pitch, 0],
    size: [size, size, 0.05],
    color: v === 1 ? 'orange' : 'blue',
    info: `wejście ${i + 1}: ${v === 1 ? 'przycięcie' : 'gładko'}`,
  }));
  return { actor: items, bottom: box.y1 - rows * pitch, id };
}

function view(s: SandboxState): SceneSpec {
  const g = entryGrid(s.seq, { x0: -10.6, x1: 10.6, y1: 4.6 });
  const labels: LabelItem[] = [
    { key: 'title', pos: [-10.6, 5.6, 0], text: `${fmtInt(s.seq.length)} wejść, kolejno: wiersz po wierszu`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legend', pos: [-10.6, g.bottom - 0.7, 0], text: 'pomarańczowe: przycięcie · niebieskie: gładko', style: 'muted', anchor: 'left' },
  ];
  if (s.worlds) labels.push({ key: 'worlds', pos: [-10.6, g.bottom - 1.6, 0], text: `${fmtInt(s.worlds.done)} światów: test alarmuje w ${fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1)}`, style: 'value', anchor: 'left' });
  return { camera: CAM, actors: [{ kind: 'blocks', id: g.id, shape: 'box', items: g.actor }, { kind: 'labels', id: 'pias-podpisy', items: labels }], caption: 'Jeden wieczór wylosowany z ustawień suwaków.' };
}

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe wieczory (to nie jest ciąg z kroków; inne losowanie: pole „Ziarno” pod sceną). Gdy lepkość równa się szansie przycięcia, a naprzemienność i zmiana wieczorem są wyłączone, wejścia są niezależne i ${fmtInt(WORLDS)} światów daje alarm w kilku procentach (dokładny test jest ostrożny, więc zwykle poniżej ${fmtPct(ALPHA)}). Podnieś lepkość: serie się wydłużają. Włącz naprzemienność: serii robi się za dużo.`,
  params: [
    { id: 'n', label: 'liczba wejść', kind: 'slider', default: 40, min: 10, max: 500, step: 10, format: (v) => fmtInt(v) },
    { id: 'p', label: 'szansa przycięcia', kind: 'slider', default: 0.4, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'sticky', label: 'lepkość: szansa przycięcia zaraz po przycięciu', help: 'Równa szansie przycięcia = wejścia niezależne. Przy szansie powyżej 50% lepkość nie może spaść poniżej (2 × szansa − 1) / szansa; niższe ustawienie świat podnosi do tej granicy.', kind: 'slider', default: 0.4, min: 0, max: 0.95, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'alternate', label: 'naprzemienność (dwa serwery na zmianę)', kind: 'toggle', default: false },
    { id: 'd', label: 'zmiana wieczorem', help: 'Pierwsza połowa wejść: szansa − zmiana, druga: szansa + zmiana.', kind: 'slider', default: 0, min: 0, max: 30, step: 5, format: pp },
  ],
  init: (env) => {
    const w = worldOf(env);
    return { w, seq: drawEntries(w, env.rng(STREAM_SANDBOX)), stickyAsked: Number(env.params.sticky), worlds: null };
  },
  view,
  readouts: (s) => {
    const a = s.seq.reduce((x, v) => x + v, 0);
    const b = s.seq.length - a;
    const R = countRuns(s.seq);
    const both = a > 0 && b > 0;
    const mom = runMoments(a, b);
    const bell = bellRuns(R, a, b);
    const ex = exactRuns(R, a, b);
    const out: Readout[] = [
      { label: 'przycięcia (P) / gładkie (·)', text: `${fmtInt(a)} / ${fmtInt(b)}` },
      {
        label: 'lepkość użyta w świecie',
        text: s.w.sticky > s.stickyAsked + 1e-9 ? `${fmtFixed(s.w.sticky, 2)} (podniesiona: przy szansie ${fmtPct(s.w.p)} niższa jest niemożliwa)` : fmtFixed(s.w.sticky, 2),
      },
      { label: 'liczba serii', text: fmtInt(R), value: R, strong: true },
      { label: 'średnia liczba serii przy losowej kolejności', text: both ? fmtFixed(mom.mean, 1) : NO_VALUE, value: both ? mom.mean : undefined },
      { label: 'rozrzut liczby serii', text: both ? fmtFixed(mom.sd, 2) : NO_VALUE, value: both ? mom.sd : undefined },
      { label: 'z', text: both ? fmtFixed(bell.z, 2) : NO_VALUE, value: both ? bell.z : undefined },
      { label: 'wartość p (dokładnie, dwustronnie)', text: both ? fmtP(ex.two) : NO_VALUE, strong: true },
      { label: 'wartość p (dzwon)', text: both ? fmtP(bell.p) : NO_VALUE },
      { label: 'najdłuższa seria przycięć', text: fmtCount(longestRun(s.seq, 1), 'wejście', 'wejścia', 'wejść'), value: longestRun(s.seq, 1) },
    ];
    if (s.worlds) out.push({ label: 'odsetek alarmów w światach', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const alarm = exactP01(drawEntries(s.w, rng)) < ALPHA;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};
