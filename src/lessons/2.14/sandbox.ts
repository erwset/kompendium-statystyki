/**
 * Lekcja 2.14 — piaskownica: wskaźnik (czas przestoju / czas klatki / oba), wykładnik ogona przestojów
 * 0,8–3, liczba pomiarów 10–100 000, 1 albo 20 światów, statystyka bieżąca (średnia / mediana /
 * średnia po ucięciu górnego 0,1%). Odczyty: prawdziwa wartość (albo „nie istnieje”), ile światów w pasie ±10%,
 * ile poniżej prawdy, udział największego pomiaru w sumie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  ALPHA,
  ALPHA_RANGE,
  BAND,
  FRAME_MEAN,
  FRAME_TRIMMED,
  MEDIAN_MS,
  N_TASK,
  N_VALUES,
  STREAM_SB_FRAMES,
  STREAM_SB_STALLS,
  TRIM,
  WORLDS,
  countBelow,
  countInBand,
  roundTo,
  runAt,
  simulateFrames,
  simulateStalls,
  stallMean,
  stallMedian,
  trimmedTruth,
  typicalWorld,
  pointIndex,
  type RunStat,
  type WorldSet,
} from './model';
import { CAM_MAIN, MAIN, bandLabel, label, linePoints, ofWorlds, plotScene, pomiarow, series, swiatow, truthLine, yRatio, ySec, type Frame } from './scene';

export type Metric = 'przestoj' | 'klatka' | 'oba';

export interface SandboxState {
  metric: Metric;
  alpha: number;
  n: number;
  worlds: number;
  stat: RunStat;
  frames: WorldSet | null;
  stalls: WorldSet | null;
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};
function pick<T extends string>(env: Env, id: string, allowed: readonly T[], fallback: T): T {
  const v = env.params[id];
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export const STAT_NAMES: Record<RunStat, string> = { srednia: 'średnia bieżąca', mediana: 'mediana bieżąca', ucieta: `średnia bez górnego ${fmtPct(TRIM, 1)}` };

/** Prawda, do której odnosimy linie: mediana — do prawdziwej mediany, średnie (także ucięta) — do wartości oczekiwanej. */
export function stallTruth(alpha: number, stat: RunStat): number {
  return stat === 'mediana' ? stallMedian(alpha) : stallMean(alpha);
}
export const frameTruth = (stat: RunStat): number => (stat === 'mediana' ? MEDIAN_MS : FRAME_MEAN);
/** Do czego zbiega sama statystyka (dla średniej uciętej — mniej niż wartość oczekiwana). */
export function stallLimit(alpha: number, stat: RunStat): number {
  return stat === 'ucieta' ? trimmedTruth(alpha) : stallTruth(alpha, stat);
}

/** Tryb osi: stosunek do prawdy albo sekundy (gdy wartości oczekiwanej nie ma). */
export const ratioMode = (s: SandboxState): boolean => s.metric === 'klatka' || s.stat === 'mediana' || Number.isFinite(stallMean(s.alpha));

export function initSandbox(env: Env, o: { metric: Metric; alpha: number; n: number; worlds: number; stat: RunStat }, streams: [number, number] = [STREAM_SB_FRAMES, STREAM_SB_STALLS]): SandboxState {
  return {
    ...o,
    frames: o.metric !== 'przestoj' ? simulateFrames(env, streams[0], o.n, o.worlds, o.stat) : null,
    stalls: o.metric !== 'klatka' ? simulateStalls(env, streams[1], o.n, o.worlds, [[o.alpha, o.stat]])[0] : null,
  };
}

/** Linie, podpisy i obraz piaskownicy w ramce f (używane też w zadaniu-predykcji). */
export function sandboxScene(s: SandboxState, f: Frame, camera = CAM_MAIN, caption?: string): SceneSpec {
  const ratio = ratioMode(s);
  const width = s.worlds === 1 ? 2.6 : 1.5;
  const lines: LineSeries[] = [];
  if (s.frames) {
    const tr = frameTruth(s.stat);
    lines.push(...s.frames.lines.map((L, i) => series(`k${i}`, linePoints(f, L, (v) => (ratio ? yRatio(f, v / tr) : ySec(f, v / 1000)), s.n), 'blue', { width, opacity: s.stalls ? 0.45 : 0.75 })));
  }
  if (s.stalls) {
    const tr = stallTruth(s.alpha, s.stat);
    lines.push(...s.stalls.lines.map((L, i) => series(`p${i}`, linePoints(f, L, (v) => (ratio ? yRatio(f, v / tr) : ySec(f, v)), s.n), 'orange', { width })));
  }
  const truthText = s.stat === 'mediana' ? 'prawdziwa mediana' : 'wartość oczekiwana';
  const t = truthLine(f, truthText, ratio ? 1 : 0);
  const labels: LabelItem[] = [t.label];
  if (ratio) labels.push(label('pas', f.x1, yRatio(f, 1 - BAND) - 0.4, `pas ±${fmtPct(BAND)}`, { style: 'muted', anchor: 'right', tags: ['pas'], keepLit: true }));
  const main = s.stalls ?? s.frames!;
  const legend = s.metric === 'klatka' ? 'czas klatki' : s.metric === 'przestoj' ? `przestoje, wykładnik ${fmtNum(s.alpha, 1)}` : `klatki i przestoje (wykładnik ${fmtNum(s.alpha, 1)})`;
  labels.push(bandLabel(f, 'legenda', 'left', 1, `${legend} · ${STAT_NAMES[s.stat]}`));
  if (ratio) labels.push(bandLabel(f, 'wynik', 'right', 2, `po ${fmtInt(s.n)}: w pasie ${ofWorlds(countInBand(main, s.n, mainTruth(s)), s.worlds)}`, { color: s.stalls ? 'orange' : 'blue' }));
  return plotScene({
    camera,
    f,
    ratio: ratio ? 1 : 0,
    sec: ratio ? 0 : 1,
    ratioTitle: s.stat === 'mediana' ? 'mediana / prawdziwa mediana' : 'średnia / wartość oczekiwana',
    secTitle: `${STAT_NAMES[s.stat]} [s]`,
    band: ratio ? 1 : 0,
    lines: [t.line, ...lines],
    labels,
    caption:
      caption ??
      (ratio
        ? `${s.worlds === 1 ? 'Jeden świat' : swiatow(s.worlds)} po ${pomiarow(s.n)}. Wysokość linii to statystyka bieżąca podzielona przez prawdziwą wartość.`
        : `Wykładnik ${fmtNum(s.alpha, 1)}: wartość oczekiwana nie istnieje, więc oś pionowa jest w sekundach (skala logarytmiczna).`),
  });
}

/**
 * Udział największego pomiaru w sumie dla świata typowego, liczony z liczb pokazanych we wzorze (zaokrąglonych).
 * Przy małych sumach więcej miejsc, a największy pomiar dostaje tyle miejsc, żeby miał co najmniej trzy cyfry
 * znaczące (4,62 zamiast 4,6) — wtedy iloraz pokazanych liczb jest bliski dokładnemu, a odczyt i wzór pokazują to samo.
 */
export function shownShare(set: WorldSet, n: number) {
  const i = typicalWorld(set, n);
  const L = set.lines[i];
  const p = pointIndex(n);
  const d = L.sum[p] < 10 ? 3 : L.sum[p] < 1000 ? 2 : 1;
  const dMax = Math.max(d, Math.min(4, 2 - Math.floor(Math.log10(Math.max(L.max[p], 1e-9)))));
  const max = roundTo(L.max[p], dMax);
  const sum = roundTo(L.sum[p], d);
  return { i, L, d, dMax, max, sum, share: max / sum };
}
const sharePct = (x: number): string => fmtPct(x, x < 0.0001 ? 4 : x < 0.01 ? 3 : 2);

/** Prawda dla wskaźnika głównego (przestoje, a gdy ich nie ma — klatki). */
const mainTruth = (s: SandboxState): number => (s.stalls ? stallTruth(s.alpha, s.stat) : frameTruth(s.stat));

export const sandbox: Demo<SandboxState> = {
  intro: `Wybierz wskaźnik i przesuwaj wykładnik ogona przestojów: przy ${fmtNum(ALPHA, 1)} lejek zwęża się bardzo wolno, przy dużym wykładniku zachowuje się prawie jak czas klatki, a przy 1 i mniej średnia nie ma do czego zbiegać. Przełącz statystykę na medianę albo na średnią bez górnego ${fmtPct(TRIM, 1)} i porównaj, gdzie kończą linie.`,
  params: [
    {
      id: 'wskaznik',
      label: 'Wskaźnik',
      kind: 'choice',
      default: 'przestoj',
      options: [
        { value: 'przestoj', label: 'czas przestoju' },
        { value: 'klatka', label: 'czas klatki' },
        { value: 'oba', label: 'oba' },
      ],
    },
    { id: 'alfa', label: 'Wykładnik ogona przestojów', help: 'Im mniejszy, tym cięższy ogon. Przy 1 lub mniej wartość oczekiwana nie istnieje.', kind: 'slider', default: ALPHA, min: ALPHA_RANGE[0], max: ALPHA_RANGE[1], step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'n', label: 'Liczba pomiarów', kind: 'slider', default: N_TASK, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: [...N_VALUES], scale: 'log', format: fmtInt },
    {
      id: 'swiaty',
      label: 'Liczba światów',
      kind: 'choice',
      default: String(WORLDS),
      options: [
        { value: String(WORLDS), label: fmtInt(WORLDS) },
        { value: '1', label: '1' },
      ],
    },
    {
      id: 'stat',
      label: 'Statystyka bieżąca',
      kind: 'choice',
      default: 'srednia',
      options: [
        { value: 'srednia', label: 'średnia' },
        { value: 'mediana', label: 'mediana' },
        { value: 'ucieta', label: `średnia bez górnego ${fmtPct(TRIM, 1)}` },
      ],
    },
  ],
  init(env) {
    const n = num(env, 'n', N_TASK);
    return initSandbox(env, {
      metric: pick(env, 'wskaznik', ['przestoj', 'klatka', 'oba'] as const, 'przestoj'),
      alpha: roundTo(Math.min(ALPHA_RANGE[1], Math.max(ALPHA_RANGE[0], num(env, 'alfa', ALPHA))), 1),
      n: N_VALUES.includes(n) ? n : N_TASK,
      worlds: env.params.swiaty === '1' ? 1 : WORLDS,
      stat: pick(env, 'stat', ['srednia', 'mediana', 'ucieta'] as const, 'srednia'),
    });
  },
  view: (s) => sandboxScene(s, MAIN),
  formulas(s): LiveFormula[] {
    const set = s.stalls ?? s.frames!;
    const isStall = !!s.stalls;
    const unit = isStall ? 's' : 'ms';
    const { i, L, d, dMax, max, sum, share } = shownShare(set, s.n);
    const out: LiveFormula[] = [
      {
        result: { label: 'udział największego pomiaru w sumie', value: share, text: sharePct(share), tag: 'udzial' },
        expr: [{ label: `największy pomiar (${unit})`, value: max, text: fmtFixed(max, dMax) }, '/', { label: `suma wszystkich (${unit})`, value: sum, text: fmtFixed(sum, d) }],
        note: s.worlds === 1 ? 'Ten jeden świat.' : `Świat nr ${fmtInt(i + 1)}: środkowy z ${fmtInt(s.worlds)} pod względem tego udziału.`,
      },
    ];
    if (ratioMode(s)) {
      const v = roundTo(runAt(L, s.n), isStall ? 3 : 2);
      const tr = roundTo(mainTruth(s), isStall ? 3 : 2);
      const d = isStall ? 3 : 2;
      out.push({
        result: { label: 'wysokość linii na osi pionowej', value: v / tr, text: fmtFixed(v / tr, 3) },
        expr: [{ label: `${STAT_NAMES[s.stat]} po ${fmtInt(s.n)} (${unit})`, value: v, text: fmtFixed(v, d) }, '/', { label: `${s.stat === 'mediana' ? 'prawdziwa mediana' : 'wartość oczekiwana'} (${unit})`, value: tr, text: fmtFixed(tr, d) }],
      });
    }
    return out;
  },
  readouts(s): Readout[] {
    const out: Readout[] = [];
    if (s.stalls) {
      const e = stallMean(s.alpha);
      out.push(Number.isFinite(e) ? { label: 'wartość oczekiwana przestoju', text: `${fmtFixed(e, 2)} s`, value: roundTo(e, 2), strong: true } : { label: 'wartość oczekiwana przestoju', text: 'nie istnieje (nieskończona)', strong: true });
      if (s.stat === 'ucieta') out.push({ label: `średnia bez górnego ${fmtPct(TRIM, 1)} zbiega do`, text: `${fmtFixed(stallLimit(s.alpha, s.stat), 2)} s`, value: roundTo(stallLimit(s.alpha, s.stat), 2) });
    }
    if (s.frames) {
      out.push({ label: 'wartość oczekiwana czasu klatki', text: `${fmtFixed(FRAME_MEAN, 2)} ms`, value: roundTo(FRAME_MEAN, 2) });
      if (s.stat === 'ucieta') out.push({ label: `czas klatki bez górnego ${fmtPct(TRIM, 1)} zbiega do`, text: `${fmtFixed(FRAME_TRIMMED, 2)} ms`, value: roundTo(FRAME_TRIMMED, 2) });
    }
    const set = s.stalls ?? s.frames!;
    if (ratioMode(s)) {
      const tr = mainTruth(s);
      out.push({ label: `światy w pasie ±${fmtPct(BAND)}`, text: ofWorlds(countInBand(set, s.n, tr), s.worlds), tag: 'pas' });
      out.push({ label: 'światy poniżej prawdy', text: ofWorlds(countBelow(set, s.n, tr), s.worlds) });
    }
    // ten sam iloraz co we wzorze obok (z pokazanych, zaokrąglonych liczb), żeby na ekranie stała jedna liczba
    const sh = shownShare(set, s.n).share;
    out.push({ label: 'udział największego pomiaru w sumie', text: sharePct(sh), value: sh, tag: 'udzial' });
    return out;
  },
};
