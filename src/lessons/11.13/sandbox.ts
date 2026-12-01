import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, Env, Readout, Vec3 } from '../../engine/types';
import {
  BASE, EMPTY_SIM, type Interval, SIM_CHUNK, SIM_RUNS, STREAM_SIM, STREAM_WORLD, THETA_GRID, type Sim, type World, type WorldOpts,
  analysis, cupedWithTheta, drawWorld, numbers, round, shown, simChunk, simSd, widthCurve,
} from './model';
import { CAM, type Row, f2, f3, ivText, ladderActors, ladderDomain, leftActors } from './scene';

export interface SandboxState { w: World; o: WorldOpts; manual: number | null; dManual: Interval | null; curve: number[]; sim: Sim | null }

const optsOf = (env: Env): WorldOpts => ({
  n: Number(env.params.n), between: Number(env.params.between), week: Number(env.params.week), pre: Number(env.params.pre),
  effect: Number(env.params.effect), event: Number(env.params.event), assign: env.params.assign === 'mocny' ? 'mocny' : 'losowy',
});

/** Krzywa „szerokość przedziału od θ” pod drabiną. */
const CX0 = 3.0, CW = 7.3, CY0 = -7.6, CH = 4.4;
function curveActors(s: SandboxState): ActorSpec[] {
  const wmax = Math.max(...s.curve) * 1.1;
  const cx = (t: number): number => CX0 + (t / THETA_GRID[THETA_GRID.length - 1]) * CW, cy = (v: number): number => CY0 + (v / wmax) * CH;
  const theta = analysis(s.w).theta, dataW = (() => { const iv = cupedWithTheta(s.w, theta); return iv.hi - iv.lo; })();
  const marks: BlockItem[] = [{ key: 'dane', pos: [cx(Math.min(1.5, theta)), cy(dataW), 0.1] as Vec3, size: [0.3, 0.3, 0.3] as Vec3, color: 'accent' as const, info: `θ z danych ${f3(theta)}: szerokość ${f2(dataW)} ms` }];
  if (s.manual !== null && s.dManual) marks.push({ key: 'reczne', pos: [cx(s.manual), cy(s.dManual.hi - s.dManual.lo), 0.15], size: [0.3, 0.3, 0.3], color: 'orange', info: `θ ręcznie ${fmtFixed(s.manual, 2)}: szerokość ${f2(s.dManual.hi - s.dManual.lo)} ms` });
  return [
    { kind: 'axis', id: 'os-theta', from: [CX0, CY0, 0], to: [CX0 + CW, CY0, 0], ticks: [0, 0.5, 1, 1.5].map((t) => ({ t: t / 1.5, label: fmtNum(t) })), title: 'θ' },
    { kind: 'axis', id: 'os-szer', from: [CX0, CY0, 0], to: [CX0, CY0 + CH, 0], ticks: axisTicks([0, wmax], 3, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], title: 'szerokość [ms]' },
    { kind: 'lines', id: 'krzywa', series: [{ key: 'k', points: s.curve.map((v, i) => [cx(THETA_GRID[i]), cy(v), 0] as Vec3), color: 'ink', width: 2 }] },
    { kind: 'blocks', id: 'krzywa-kropki', shape: 'sphere', items: marks },
    { kind: 'labels', id: 'krzywa-podpisy', items: [
      { key: 'dane', pos: [CX0 + CW, CY0 + CH + 0.9, 0], text: '● θ z danych', style: 'muted', color: 'accent', anchor: 'right' },
      { key: 'reczne', pos: [CX0 + CW, CY0 + CH + 0.3, 0], text: '● θ ręcznie', style: 'muted', color: 'orange', anchor: 'right', opacity: s.manual === null ? 0 : 1 },
    ] },
  ];
}

function rowsOf(s: SandboxState): Row[] {
  const a = analysis(s.w), d = s.dManual ?? a.D;
  return [
    { key: 'A', label: 'A: przed/po, 2 grupy', s: shown(a.A), color: 'neutral', slot: 0 },
    { key: 'B', label: 'B: przed/po, pary', s: shown(a.B), color: 'neutral', slot: 1 },
    { key: 'C', label: 'C: z buildem − bez', s: shown(a.C), color: 'neutral', slot: 2 },
    { key: 'D', label: s.manual === null ? 'D: C + korekta' : `D: θ = ${fmtFixed(s.manual, 2)}`, s: shown(d), color: 'accent', slot: 3 },
    { key: 'E', label: 'E: C + zmiana (θ = 1)', s: shown(a.E), color: 'neutral', slot: 4 },
  ];
}

const pct = (k: number, n: number): string => fmtPct(k / n, 1);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'between', label: 'Rozrzut między graczami', kind: 'slider', default: BASE.between, min: 0, max: 6, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'week', label: 'Szum tygodnia 2 (po)', help: 'Tydzień 1 ustawia suwak „Szum pomiaru sprzed zmiany”.', kind: 'slider', default: BASE.week, min: 0.3, max: 3, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'pre', label: 'Szum pomiaru sprzed zmiany', kind: 'slider', default: BASE.pre, min: 0.3, max: 4, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: BASE.n, min: 50, max: 2000, step: 50, format: (v) => fmtInt(v) },
    { id: 'effect', label: 'Efekt buildu', kind: 'slider', default: BASE.effect, min: -2, max: 1, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'event', label: 'Zdarzenie współbieżne', kind: 'slider', default: BASE.event, min: -1, max: 1, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'auto', label: 'θ z danych', kind: 'toggle', default: true },
    { id: 'theta', label: 'θ ręcznie', help: 'Działa po wyłączeniu „θ z danych”.', kind: 'slider', default: 1, min: 0, max: 1.5, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'assign', label: 'Przydział buildu', kind: 'choice', default: 'losowy', options: [{ value: 'losowy', label: 'losowy (skrót)' }, { value: 'mocny', label: 'mocny sprzęt pierwszy' }] },
  ],
  init: (env) => {
    const o = optsOf(env), w = drawWorld(env.rng(STREAM_WORLD), o), manual = env.params.auto === false ? Number(env.params.theta) : null;
    return { w, o, manual, dManual: manual === null ? null : cupedWithTheta(w, manual), curve: widthCurve(w), sim: null };
  },
  view: (s) => {
    const rows = rowsOf(s);
    return {
      camera: CAM,
      actors: [
        ...leftActors(s.w, 0, 0),
        ...ladderActors(rows, { x0: 2.4, w: 7.9, yTop: 7.2, gap: 1.35, axisY: 0.6, domain: ladderDomain(rows.flatMap((r) => [r.s.lo, r.s.hi]), s.o.effect), truth: true, truthAt: s.o.effect, title: 'Przedziały 95% dla efektu buildu', titleY: 9.5 }),
        ...curveActors(s),
      ],
      caption: 'Na dole: szerokość przedziału po korekcie dla każdego θ; najwęższa blisko θ z danych.',
    };
  },
  readouts: (s) => {
    const a = analysis(s.w), d = s.dManual ?? a.D, nb = numbers(s.w);
    const out: Readout[] = [
      { label: 'korelacja tygodni', text: f3(a.r), value: a.r },
      { label: 'θ z danych', text: f3(a.theta), value: a.theta, strong: s.manual === null },
      ...rowsOf(s).map((r) => ({ label: `przedział ${r.key}`, text: `${f2(r.s.est)} ms, ${ivText(r.s)}` })),
      { label: 'B / A (wzór √(1 − korelacja))', text: `wzór ${f3(Math.sqrt(Math.max(0, 1 - nb.r3)))} · z danych ${f3(nb.ratioPair)}` },
      { label: 'D / C (wzór √(1 − korelacja²))', text: `wzór ${f3(Math.sqrt(Math.max(0, 1 - nb.r3 * nb.r3)))} · z danych ${f3(s.dManual ? round((d.hi - d.lo) / (a.C.hi - a.C.lo), 3) : nb.ratioCuped)}` },
    ];
    if (s.sim && s.sim.runs > 1) {
      const m = s.sim, n = m.runs;
      out.push(
        { label: `rozrzut wyniku C (${fmtInt(n)} przebiegów)`, text: `${f3(simSd(m.sumRaw, m.sumRaw2, n))} ms` },
        { label: 'rozrzut wyniku po korekcie (θ z danych)', text: `${f3(simSd(m.sumAdj, m.sumAdj2, n))} ms` },
        { label: 'średni wynik B', text: `${f2(m.sumB / n)} ms` },
        { label: 'obejmuje prawdę: B / C / D', text: `${pct(m.coverB, n)} / ${pct(m.coverC, n)} / ${pct(m.coverD, n)}`, strong: true },
      );
    }
    return out;
  },
  actions: [{
    id: 'sim', label: `${fmtInt(SIM_RUNS)} przebiegów`,
    run: function* (s, env) {
      const rng = env.rng(STREAM_SIM);
      let sim: Sim = EMPTY_SIM;
      while (sim.runs < SIM_RUNS) {
        sim = simChunk(sim, rng, s.o, SIM_CHUNK);
        if (sim.runs < SIM_RUNS) yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim?.runs ?? 0) / SIM_RUNS,
  }],
  intro: 'Zmieniaj rozrzut między graczami i szumy, a zobaczysz, kiedy korekta pomaga. Wyłącz „θ z danych” i przesuwaj „θ ręcznie”: pomarańczowa kropka na krzywej pokaże, że θ dalekie od wartości z danych daje szerszy przedział. Przełącz przydział na „mocny sprzęt pierwszy” i porównaj C z D. „1 000 przebiegów” liczy, jak często przedziały obejmują prawdę.',
};
