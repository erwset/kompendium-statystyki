/**
 * Lekcja 8.H2 — piaskownica: nowe zdarzenia z wybranego układu w wybranej strefie, wzór Clarka–Evansa
 * (z poprawką pasa brzegowego albo bez) i akcja „999 rozsiań” — świat bez efektu z symulacji w tej samej bryle.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { axisTicks, binCounts, linearScale } from '../../engine/scales';
import { bandFromPx, flatCamera, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, LabelItem, Readout, Vec3 } from '../../engine/types';
import { clarkEvansCorrected } from '../../stats/spatial';
import { clarkEvans, type TestResult } from '../../stats/htest';
import { ZONES, boxVolume } from '../../world';
import { BORDER_MIN_USED, CLUSTER_SIZE, borderMinEvents, PAIR_MAX, STREAM_SANDBOX, STREAM_SANDBOX_SIM, SIM_RESAMPLES, ZONE_LIST, boxOf, drawPattern, meanOf, neighbours, tablesIn, uniformMeanDraw, withDuplicates, type Pattern, type SandboxZone } from './model';
import { VIEW_OBLIQUE, fitScale, projector, zoneActors } from './scene';

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const AREA = SCENE_AREA.piaskownica;
const FRAME: Band = bandFromPx(30, 654, 52, 372, CAM, AREA);
const HIST: Band = bandFromPx(40, 644, 396, 578, CAM, AREA);
const TITLE = bandFromPx(20, 21, 20, 21, CAM, AREA);
const CHUNK = 111;

const PATTERNS: Array<{ value: Pattern; label: string }> = [
  { value: 'losowy', label: 'losowy' },
  { value: 'pary', label: 'pary' },
  { value: 'skupiska', label: `skupiska po ${fmtInt(CLUSTER_SIZE)}` },
  { value: 'regularny', label: 'regularny' },
  { value: 'stoly', label: 'zależny od odległości od stołów' },
];
const zoneName = (z: SandboxZone): string => ZONES.find((x) => x.id === z)?.name ?? z;

export interface SandboxState {
  zone: SandboxZone;
  pattern: Pattern;
  n: number;
  edge: boolean;
  points: Vec3[];
  dups: number;
  sim: { values: number[]; done: number } | null;
}

interface Tests {
  plain: TestResult;
  shown: TestResult;
}

function testsOf(st: SandboxState): Tests {
  const box = boxOf(st.zone);
  const plain = clarkEvans(st.points, boxVolume(box));
  const shown = st.edge ? clarkEvansCorrected(st.points, { min: box.min, max: box.max }, { correction: 'border' }) : plain;
  return { plain, shown };
}

const stepVal = (r: TestResult, key: string): number => {
  const s = r.steps.find((x) => x.key === key);
  return s && typeof s.value === 'number' ? s.value : NaN;
};
const fix = (v: number, d: number): string => (Number.isFinite(v) ? fmtFixed(v, d) : '—');
/** Odczyt z wartością tylko wtedy, gdy liczba istnieje (pusty wynik przy za małej liczbie zdarzeń → „—”). */
const ro = (label: string, v: number, d: number, strong = false): Readout => (Number.isFinite(v) ? { label, text: fmtFixed(v, d), value: v, strong } : { label, text: '—', strong });

function simP(st: SandboxState, obs: number): number | null {
  if (!st.sim || st.sim.done === 0) return null;
  const v = st.sim.values;
  const le = v.filter((x) => x <= obs + 1e-12).length;
  const ge = v.filter((x) => x >= obs - 1e-12).length;
  return Math.min(1, (2 * (Math.min(le, ge) + 1)) / (v.length + 1));
}

function histogramActors(st: SandboxState, obs: number, expected: number): ActorSpec[] {
  if (!st.sim) return [];
  const vals = st.sim.values;
  const lo = Math.min(obs, expected, ...vals);
  const hi = Math.max(obs, expected, ...vals);
  const pad = Math.max(0.05, (hi - lo) * 0.08);
  const domain: [number, number] = [Math.max(0, lo - pad), hi + pad];
  const bins = 40;
  const counts = binCounts(vals, { min: domain[0], max: domain[1], bins });
  const axisY = HIST.y0 + 0.9;
  const top = HIST.y1 - 1.5;
  const x = linearScale(domain, [HIST.x0, HIST.x1]);
  const peak = Math.max(1, ...counts);
  const w = (HIST.x1 - HIST.x0) / bins;
  const items: BlockItem[] = counts.map((c, i) => {
    const h = Math.max(0.001, (c / peak) * (top - axisY));
    return { key: `h${i}`, pos: [HIST.x0 + (i + 0.5) * w, axisY + h / 2, 0], size: [w * 0.9, h, 0.02], color: 'blueSoft', opacity: c > 0 ? 0.9 : 0 };
  });
  const ox = x(obs);
  const ex = x(expected);
  const obsLeft = ox < ex;
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [HIST.x0, HIST.y1, 0], text: `świat bez efektu: ${fmtCount(st.sim.done, 'rozsianie', 'rozsiania', 'rozsiań')} w tej samej bryle`, style: 'normal', anchor: 'left' },
    { key: 'obs', pos: [ox, top + 0.75, 0], text: `dane ${fmtFixed(obs, 3)}`, style: 'value', color: 'accent', anchor: obsLeft ? 'right' : 'left' },
    { key: 'wzor', pos: [ex, top + 0.75, 0], text: `wzór ${fmtFixed(expected, 3)}`, style: 'value', anchor: obsLeft ? 'left' : 'right' },
  ];
  return [
    { kind: 'blocks', id: 'pias-hist', shape: 'box', items },
    { kind: 'axis', id: 'pias-os', from: [HIST.x0, axisY, 0], to: [HIST.x1, axisY, 0], ticks: axisTicks(domain, 6, (v) => fmtNum(v, 2)), title: 'średnia odległość [m]' },
    {
      kind: 'lines',
      id: 'pias-kreski',
      series: [
        { key: 'obs', points: [[ox, axisY, 0.05], [ox, top + 0.4, 0.05]], color: 'accent', width: 3 },
        { key: 'wzor', points: [[ex, axisY, 0.05], [ex, top + 0.4, 0.05]], color: 'ink', width: 2, dashed: true },
      ],
    },
    { kind: 'labels', id: 'pias-podpisy', items: labels },
  ];
}

const BORDER_FROM = borderMinEvents(boxOf('warsztat'));
const BORDER_NOTE = Number.isFinite(BORDER_FROM)
  ? `Poprawka pasa brzegowego zostawia w Warsztacie średnio co najmniej ${fmtInt(BORDER_MIN_USED)} zdarzeń dopiero od ok. ${fmtInt(BORDER_FROM)} zdarzeń — przy mniejszej liczbie pas zjada prawie całą niską bryłę. `
  : '';

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe zdarzenia (inne niż w krokach). Zmieniaj układ, liczbę zdarzeń, strefę i duplikaty; patrz na R według wzoru. Akcja „${fmtInt(SIM_RESAMPLES)} rozsiań” buduje świat bez efektu w tej samej bryle — porównaj R według wzoru z R względem symulacji, zwłaszcza w płaskim Tarasie. ${BORDER_NOTE}Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba zdarzeń', kind: 'slider', default: 30, min: 10, max: 150, step: 5, format: (v) => fmtInt(v) },
    { id: 'uklad', label: 'typ układu', kind: 'choice', default: 'losowy', options: PATTERNS },
    { id: 'odleglosc', label: 'odległość w parze / rozrzut skupiska (m)', kind: 'slider', default: 0.3, min: 0.1, max: 1, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'strefa', label: 'strefa', kind: 'choice', default: 'warsztat', options: ZONE_LIST.map((z) => ({ value: z, label: zoneName(z) })) },
    { id: 'duplikaty', label: 'liczba duplikatów', kind: 'slider', default: 0, min: 0, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'brzeg', label: 'poprawka pasa brzegowego', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const p = env.params;
    const zone = (ZONE_LIST.includes(p.strefa as SandboxZone) ? p.strefa : 'warsztat') as SandboxZone;
    const pattern = String(p.uklad) as Pattern;
    const n = Number(p.n);
    const raw = drawPattern(pattern, n, boxOf(zone), zone, Number(p.odleglosc), env.rng(STREAM_SANDBOX));
    const d = withDuplicates(raw, Number(p.duplikaty));
    return { zone, pattern, n: d.points.length, edge: p.brzeg === true, points: d.points, dups: d.used, sim: null };
  },
  view: (st) => {
    const box = boxOf(st.zone);
    const scale = fitScale(FRAME, box, [VIEW_OBLIQUE]);
    const proj = projector(FRAME, box, VIEW_OBLIQUE, scale);
    const nn = neighbours(st.points);
    const marked = Array.from({ length: st.dups }, (_, j) => st.points.length - st.dups + j);
    const actors = zoneActors({
      id: 'pias',
      box,
      proj,
      scale,
      points: st.points,
      nb: nn.nb,
      dist: nn.dist,
      tables: st.zone === 'warsztat' || st.pattern === 'stoly' ? tablesIn(box) : [],
      marked,
      ballSize: 0.16,
      info: (i) => `zdarzenie ${fmtInt(i + 1)}: sąsiad ${fmtFixed(nn.dist[i], 2)} m`,
    });
    const t = testsOf(st);
    actors.push({
      kind: 'labels',
      id: 'pias-tytul',
      items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${zoneName(st.zone)}: ${fmtCount(st.points.length, 'zdarzenie', 'zdarzenia', 'zdarzeń')}, R według wzoru ${fix(t.shown.statistic, 2)}`, style: 'title', anchor: 'left' }],
    });
    actors.push(...histogramActors(st, stepVal(t.plain, 'observedMean'), stepVal(t.plain, 'expectedMean')));
    return { camera: CAM, actors, caption: st.dups > 0 ? 'Pomarańczowe kulki — duplikaty (ten sam zapis drugi raz); odcinki — do najbliższego sąsiada.' : `Kulki — zdarzenia; odcinki — do najbliższego sąsiada, pomarańczowe bliżej niż ${fmtNum(PAIR_MAX)} m.` };
  },
  readouts: (st) => {
    const t = testsOf(st);
    const obsPlain = stepVal(t.plain, 'observedMean');
    const out: Readout[] = [
      ro(st.edge ? 'średnia zaobserwowana (zdarzenia dalej od ściany niż pas)' : 'średnia zaobserwowana [m]', stepVal(t.shown, 'observedMean'), 3),
      ro('oczekiwana ze wzoru [m]', stepVal(t.shown, 'expectedMean'), 3),
      ro('R według wzoru', t.shown.statistic, 2, true),
      ro('z', stepVal(t.shown, 'z'), 2),
      { label: 'p ze wzoru (dwustronnie)', text: Number.isFinite(t.shown.pValue) ? fmtP(t.shown.pValue) : '—' },
    ];
    if (st.edge) {
      const used = stepVal(t.shown, 'used');
      const buffer = stepVal(t.shown, 'buffer');
      out.push({ label: Number.isFinite(buffer) ? `zdarzenia dalej od ściany niż pas ${fmtFixed(buffer, 2)} m` : 'zdarzenia dalej od ściany niż pas', text: Number.isFinite(used) ? `${fmtInt(used)} z ${fmtInt(st.points.length)}` : 'za mało — wynik pusty' });
    }
    if (st.dups > 0) out.push({ label: 'duplikaty (najwyżej połowa zapisów)', text: fmtInt(st.dups) });
    if (st.sim && st.sim.done > 0) {
      const m = meanOf(st.sim.values);
      out.push({ label: 'średnia z symulacji [m]', text: fmtFixed(m, 3), value: m });
      out.push({ label: 'R względem symulacji (bez poprawki)', text: fmtFixed(obsPlain / m, 2), value: obsPlain / m, strong: true });
      const p = simP(st, obsPlain);
      if (p !== null) out.push({ label: 'p z symulacji (dwustronnie)', text: fmtP(p), strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'rozsiania',
      label: `${fmtInt(SIM_RESAMPLES)} rozsiań`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_SIM);
        const draw = uniformMeanDraw(st.points.length, boxOf(st.zone));
        const values: number[] = [];
        for (let i = 0; i < SIM_RESAMPLES; i++) {
          values.push(draw(rng));
          if ((i + 1) % CHUNK === 0 && i + 1 < SIM_RESAMPLES) yield { ...st, sim: { values: [...values], done: values.length } };
        }
        return { ...st, sim: { values, done: values.length } };
      },
      progress: (st) => (st.sim ? st.sim.done / SIM_RESAMPLES : 0),
    },
  ],
};
