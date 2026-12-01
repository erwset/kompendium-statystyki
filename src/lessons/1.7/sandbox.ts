/**
 * Lekcja 1.7 — piaskownica: trzy zbiory z kroków; dla (c) udział słabego sprzętu, odległość garbów i rozrzut
 * w grupie; szerokość koszyka; kolory według sprzętu. Przy ustawieniach domyślnych to te same sesje co w krokach
 * (ten sam strumień). Odczyty: średnia, mediana, odchylenie, skośność, ciężkość ogona, odsetek w średnia ± 1.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { BW_MS, N, NEAR_MS, SD_MS, STREAM_DATA, STRONG_MS, dataForks, WEAK_MS, WEAK_SHARE, drawArena, drawHol, drawLoad, meanShown, nearMean, roundTo, shapeOf, tailShown } from './model';
import { STEPS_VIEW, f2, panelActors, pct1, sesji, type Panel } from './scene';

export interface SandboxState {
  set: 'a' | 'b' | 'c';
  values: number[];
  weak: boolean[];
  bw: number;
  colored: boolean;
  share: number;
  gap: number;
  sd: number;
}

const numP = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const UNIT = { a: 'ms', b: 's', c: 'ms' } as const;
const NAME = { a: '(a) Hol, jeden sprzęt', b: '(b) czasy ładowania Areny', c: '(c) Arena, dwa rodzaje sprzętu' } as const;

/** Dziedzina osi: pełne koszyki od lewej granicy. */
export function domainOf(st: Pick<SandboxState, 'set' | 'bw' | 'gap' | 'sd'>): [number, number] {
  let lo: number;
  let hi: number;
  if (st.set === 'a') [lo, hi] = [5, 20];
  else if (st.set === 'b') [lo, hi] = [0, 30];
  else [lo, hi] = [Math.max(0, Math.floor(STRONG_MS - 4.5 * st.sd)), Math.ceil(STRONG_MS + st.gap + 4.5 * st.sd)];
  const bins = Math.max(1, Math.ceil((hi - lo) / st.bw - 1e-9));
  return [lo, lo + bins * st.bw];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'zbior',
      label: 'Zbiór',
      kind: 'choice',
      default: 'c',
      options: [
        { value: 'a', label: '(a) Hol, jeden sprzęt' },
        { value: 'b', label: '(b) czasy ładowania' },
        { value: 'c', label: '(c) Arena, dwa rodzaje sprzętu' },
      ],
    },
    { id: 'udzial', label: 'Udział słabego sprzętu (c)', kind: 'slider', min: 0, max: 1, step: 0.05, default: WEAK_SHARE, format: (v) => fmtPct(v) },
    { id: 'odleglosc', label: 'Odległość garbów (c)', kind: 'slider', min: 0, max: 15, step: 0.5, default: WEAK_MS - STRONG_MS, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'rozrzut', label: 'Rozrzut w grupie (c)', kind: 'slider', min: 1, max: 5, step: 0.5, default: SD_MS, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'koszyk', label: 'Szerokość koszyka', kind: 'slider', min: 0.1, max: 5, step: 0.1, default: BW_MS, format: (v) => fmtNum(v, 1), help: 'W ms, a dla czasów ładowania w sekundach.' },
    { id: 'koloruj', label: 'Koloruj według sprzętu (c)', kind: 'toggle', default: false },
  ],
  intro: `Trzy zbiory po ${sesji(N)} z kroków. Suwaki z dopiskiem (c) zmieniają tylko Arenę: mocny sprzęt ma ok. ${fmtNum(STRONG_MS)} ms, słaby stoi o „odległość garbów” dalej. Zmniejsz odległość poniżej ok. dwóch rozrzutów w grupie: histogram ma wtedy jeden garb, choć grup dalej jest dwie. Włącz kolory, żeby je zobaczyć. Potem zmień szerokość koszyka i patrz, kiedy garby giną albo rozpadają się na szum.`,
  init(env): SandboxState {
    const set = (['a', 'b', 'c'].includes(String(env.params.zbior)) ? env.params.zbior : 'c') as SandboxState['set'];
    const share = roundTo(numP(env.params.udzial, WEAK_SHARE), 2);
    const gap = numP(env.params.odleglosc, WEAK_MS - STRONG_MS);
    const sd = numP(env.params.rozrzut, SD_MS);
    const bw = roundTo(numP(env.params.koszyk, BW_MS), 2);
    const colored = env.params.koloruj === true;
    const r = dataForks(env.rng(STREAM_DATA));
    if (set === 'a') return { set, values: drawHol(N, r.hol), weak: [], bw, colored, share, gap, sd };
    if (set === 'b') return { set, values: drawLoad(N, r.load), weak: [], bw, colored, share, gap, sd };
    const { arena, weak } = drawArena(N, r.arena, share, sd, gap);
    return { set, values: arena, weak, bw, colored, share, gap, sd };
  },
  view(st): SceneSpec {
    const u = UNIT[st.set];
    const s = shapeOf(st.values);
    const near = nearMean(st.values);
    const [d0, d1] = domainOf(st);
    const panel: Panel = {
      id: 'sb',
      view: STEPS_VIEW,
      x0: -9.8,
      x1: 10.8,
      y0: -5.6,
      y1: 5.4,
      d0,
      d1,
      bw: st.bw,
      values: st.values,
      ...(st.set === 'c' ? { weak: st.weak } : {}),
      mode: st.set === 'c' && st.colored ? 'hw' : 'plain',
      mean: { value: meanShown(st.values), label: `średnia ${f2(meanShown(st.values))} ${u}` },
      markers: [
        { key: 'mediana', value: s.median, label: `mediana ${f2(s.median)}`, tag: 'mediana' },
        { key: 'p99', value: s.p99, label: `p99 ${f2(s.p99)}`, tag: 'p99' },
        { key: 'pas', value: near.center, label: `± ${fmtInt(NEAR_MS)} ${u}: ${pct1(near.count, st.values.length)}`, tag: 'pas', line: false },
      ],
      band: { lo: near.center - NEAR_MS, hi: near.center + NEAR_MS },
      title: `${NAME[st.set]}, koszyk ${fmtNum(st.bw, 1)} ${u}`,
      axisTitle: st.set === 'b' ? 'czas ładowania (s)' : 'czas klatki (ms)',
      showOutside: true,
    };
    const caption =
      st.set === 'c'
        ? st.colored
          ? `Niebieska warstwa: mocny sprzęt, pomarańczowa: słaby. Zaznaczony pas: średnia ± ${fmtInt(NEAR_MS)} ms.`
          : `Słupki: liczba sesji w koszyku. Zaznaczony pas: średnia ± ${fmtInt(NEAR_MS)} ms. Włącz kolory, żeby zobaczyć grupy.`
        : `Słupki: liczba sesji w koszyku. Zaznaczony pas: średnia ± ${fmtInt(NEAR_MS)} ${u}.`;
    return { camera: STEPS_VIEW.cam, actors: panelActors(panel), caption };
  },
  readouts(st): Readout[] {
    const u = UNIT[st.set];
    const s = shapeOf(st.values);
    const near = nearMean(st.values);
    const m = meanShown(st.values);
    return [
      { label: `średnia (${u})`, text: f2(m), value: m, tag: 'srednia' },
      { label: `mediana (${u})`, text: f2(s.median), value: s.median, tag: 'mediana' },
      { label: `odchylenie standardowe (${u})`, text: f2(s.sd), value: s.sd },
      { label: 'skośność', text: f2(s.skew), value: s.skew, strong: true },
      { label: 'ciężkość ogona: (p99 − mediana) / IQR', text: fmtFixed(tailShown(s), 1), value: tailShown(s), tag: 'p99', strong: true },
      { label: `sesje w średnia ± ${fmtInt(NEAR_MS)} ${u}`, text: `${fmtInt(near.count)} z ${fmtInt(st.values.length)} (${pct1(near.count, st.values.length)})`, tag: 'pas', strong: true },
    ];
  },
  formulas(st): LiveFormula[] {
    const s = shapeOf(st.values);
    const near = nearMean(st.values);
    const t = (label: string, value: number, d = 2, tag?: string) => ({ label, value: roundTo(value, d), text: fmtFixed(value, d), ...(tag ? { tag } : {}) });
    const out: LiveFormula[] = [
      {
        result: t('ciężkość ogona', tailShown(s), 1, 'p99'),
        expr: ['(', t('p99', s.p99, 2, 'p99'), '−', t('mediana', s.median, 2, 'mediana'), ')', '/', '(', t('p75', s.p75), '−', t('p25', s.p25), ')'],
      },
      { result: t('sesje w pasie (%)', (100 * near.count) / st.values.length, 1, 'pas'), expr: ['100', '×', { label: 'sesje w pasie', value: near.count, text: fmtInt(near.count), tag: 'pas' }, '/', { label: 'liczba sesji', value: st.values.length, text: fmtInt(st.values.length) }] },
    ];
    if (st.set === 'c') {
      const weakMs = STRONG_MS + st.gap;
      const mean = st.share * weakMs + (1 - st.share) * STRONG_MS;
      out.push({
        result: { label: 'średnia całości w świecie generatora (ms)', value: roundTo(mean, 2), text: fmtNum(mean, 2), tag: 'srednia' },
        expr: [
          { label: 'udział słabego', value: st.share, text: fmtNum(st.share, 2), tag: 'slaby' },
          '×',
          { label: 'średnia słabego', value: weakMs, text: fmtNum(weakMs, 1), tag: 'slaby' },
          '+',
          { label: 'udział mocnego', value: roundTo(1 - st.share, 2), text: fmtNum(1 - st.share, 2), tag: 'mocny' },
          '×',
          { label: 'średnia mocnego', value: STRONG_MS, text: fmtNum(STRONG_MS, 1), tag: 'mocny' },
        ],
      });
    }
    return out;
  },
};
