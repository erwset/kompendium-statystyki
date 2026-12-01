/**
 * Lekcja 4.3 — piaskownica: przepis „(mnożnik × stan + przyrost) modulo zegar” na tarczy dowolnego zegara 2–64.
 * Suwaki: zegar, start, mnożnik, przyrost, liczba kroków; przełącznik paska liczb; akcja „wszystkie kroki naraz”
 * (do pierwszej powtórki). Bez losowania — wszystko wynika z suwaków.
 */
import { fmtInt } from '../../engine/format';
import type { ActorSpec, Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { SANDBOX, cycleOf, gcd, lapsOf, mod, walk } from './model';
import { CAM_SANDBOX, barActors, barWindow, dialActors, label, lapTicks, miejsc, walkArcs, walkKinds, type BarLook } from './scene';

export interface SandboxState {
  m: number;
  start: number;
  a: number;
  c: number;
  /** Stany od startu: [start, x1, …]. */
  path: number[];
  /** Ciąg doprowadzony do pierwszej powtórki (akcja). */
  full: boolean;
  showBar: boolean;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback);
const n = fmtInt;

/** Liczba kroków do pierwszej powtórki (dobieg + pętla). */
const stepsToRepeat = (s: Pick<SandboxState, 'm' | 'start' | 'a' | 'c'>): number => cycleOf(s.start, s.a, s.c, s.m).sequence.length;
const distinct = (path: readonly number[]): number => new Set(path).size;

function lastStep(s: SandboxState): { from: number; raw: number; laps: number; to: number } {
  const from = s.path[s.path.length - 2];
  const raw = s.a * from + s.c;
  return { from, raw, laps: lapsOf(raw, s.m), to: s.path[s.path.length - 1] };
}

export const sandbox: Demo<SandboxState> = {
  intro:
    'Ustaw zegar i przepis „nowy stan = (mnożnik × stan + przyrost) modulo zegar”. Przy mnożniku 1 to zwykły krok o stałej długości — sprawdź regułę „zegar / NWD”. Przycisk „Wszystkie kroki naraz” prowadzi ciąg aż do pierwszej powtórki.',
  params: [
    { id: 'zegar', label: 'Zegar', kind: 'slider', default: SANDBOX.defClock, min: SANDBOX.clockMin, max: SANDBOX.clockMax, step: 1, format: (v) => miejsc(v) },
    { id: 'start', label: 'Start', help: 'Liczba większa niż zegar − 1 jest najpierw zawijana na zegarze.', kind: 'slider', default: SANDBOX.defStart, min: 0, max: SANDBOX.valueMax, step: 1 },
    { id: 'mnoznik', label: 'Mnożnik', kind: 'slider', default: SANDBOX.defMult, min: 0, max: SANDBOX.valueMax, step: 1 },
    { id: 'przyrost', label: 'Przyrost', kind: 'slider', default: SANDBOX.defInc, min: 0, max: SANDBOX.valueMax, step: 1 },
    { id: 'kroki', label: 'Liczba kroków', kind: 'slider', default: SANDBOX.defSteps, min: SANDBOX.stepsMin, max: SANDBOX.stepsMax, step: 1 },
    { id: 'pasek', label: 'Pokaż pasek liczb', kind: 'toggle', default: true },
  ],
  init(env) {
    const m = Math.min(SANDBOX.clockMax, Math.max(SANDBOX.clockMin, num(env.params.zegar, SANDBOX.defClock)));
    const start = mod(num(env.params.start, SANDBOX.defStart), m);
    const a = num(env.params.mnoznik, SANDBOX.defMult);
    const c = num(env.params.przyrost, SANDBOX.defInc);
    const steps = Math.max(SANDBOX.stepsMin, num(env.params.kroki, SANDBOX.defSteps));
    return { m, start, a, c, path: walk(start, a, c, m, steps), full: false, showBar: env.params.pasek !== false };
  },
  view(s): SceneSpec {
    const last = lastStep(s);
    const actors: ActorSpec[] = [...dialActors({ m: s.m, kind: walkKinds(s.path, s.m), hand: last.to, arcs: walkArcs(s.path, 1), info: (p) => `miejsce ${n(p)}` })];
    if (s.showBar) {
      const w = barWindow(last.raw, s.m);
      const bar: BarLook = {
        lo: w.lo,
        hi: w.hi,
        ticks: lapTicks(w.lo, w.hi, s.m),
        title: 'liczba przed zawinięciem (ostatni krok)',
        markers: [{ key: 'liczba', v: last.raw, text: `${n(s.a)} × ${n(last.from)} + ${n(s.c)} = ${n(last.raw)}`, color: 'accent' }],
        spans: [
          { key: 'obiegi', from: w.lo, to: last.laps * s.m, color: 'blue' },
          { key: 'reszta', from: last.laps * s.m, to: last.raw, color: 'accent' },
        ],
      };
      actors.push(...barActors(bar));
    }
    actors.push({ kind: 'labels', id: 'podpisy', items: [label('tytul', [0, 10.3, 0.3], `(${n(s.a)} × stan + ${n(s.c)}) modulo ${n(s.m)}, start ${n(s.start)}`, { style: 'title', keepLit: true })] });
    const k = s.path.length - 1;
    return {
      camera: CAM_SANDBOX,
      actors,
      caption: `${s.full ? 'Ciąg do pierwszej powtórki' : `Pokazane kroki: ${n(k)}`}. Niebieskie klocki: odwiedzone miejsca; pomarańczowy: pierwsze miejsce odwiedzone drugi raz; łuk w kolorze wyróżnienia: ostatni krok.`,
    };
  },
  formulas(s): LiveFormula[] {
    const last = lastStep(s);
    return [
      {
        result: { label: 'nowy stan', value: last.to, text: n(last.to), tag: 'biezacy' },
        expr: [
          { label: 'mnożnik', value: s.a, text: n(s.a) },
          '×',
          { label: 'stan', value: last.from, text: n(last.from) },
          '+',
          { label: 'przyrost', value: s.c, text: n(s.c) },
          '−',
          { label: 'zegar', value: s.m, text: n(s.m) },
          '×',
          { label: 'liczba pełnych obiegów', value: last.laps, text: n(last.laps), tag: 'obiegi' },
        ],
        note: `To samo co (${n(s.a)} × ${n(last.from)} + ${n(s.c)}) modulo ${n(s.m)}: od ${n(last.raw)} odejmujemy wszystkie pełne obiegi.`,
      },
    ];
  },
  readouts(s): Readout[] {
    const o = cycleOf(s.start, s.a, s.c, s.m);
    const g = gcd(s.c, s.m);
    const out: Readout[] = [
      { label: 'bieżące miejsce', text: n(s.path[s.path.length - 1]), value: s.path[s.path.length - 1], tag: 'biezacy', strong: true },
      { label: 'odwiedzone miejsca (pokazane kroki)', text: n(distinct(s.path)), value: distinct(s.path), tag: 'odwiedzony' },
      { label: 'długość pętli przepisu', text: n(o.cycleLength ?? 0), value: o.cycleLength ?? 0, tag: 'powtorka' },
      { label: 'kroki przed wejściem w pętlę', text: n(o.tailLength), value: o.tailLength },
      { label: `NWD(przyrost ${n(s.c)}, zegar ${n(s.m)})`, text: n(g), value: g },
    ];
    if (s.a === 1) out.push({ label: 'przy mnożniku 1: zegar / NWD', text: `${n(s.m)} / ${n(g)} = ${n(s.m / g)}`, value: s.m / g });
    return out;
  },
  actions: [
    {
      id: 'wszystkie',
      label: 'Wszystkie kroki naraz (do powtórki)',
      *run(s) {
        const total = stepsToRepeat(s);
        let cur = s;
        for (let k = 1; k <= total; k++) {
          cur = { ...s, path: walk(s.start, s.a, s.c, s.m, k), full: k === total };
          if (k < total) yield cur;
        }
        return cur;
      },
      progress: (s) => (s.path.length - 1) / Math.max(1, stepsToRepeat(s)),
    },
  ],
};
