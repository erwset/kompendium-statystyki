/**
 * Lekcja 4.1 — piaskownica: ziarno, mnożnik, przyrost i liczba kroków generatora-zabawki.
 *
 * Z lewej mapa wszystkich 100 stanów (rząd = cyfra dziesiątek = punkt): odwiedzone stany są niebieskie,
 * bieżący w kolorze accent, stan, od którego zaczyna się powtórka, pomarańczowy. Z prawej ostatnie stany
 * taśmy i długość okresu z bieżącego ziarna (findCycle ze src/stats). Na dole histogram punktów.
 * Akcja „100 kroków naraz” dokłada kroki ponad suwak (porcjami).
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { INC, MULT, POINTS, SANDBOX, SEED, SHORT, STATES, cycleOf, pointCounts, pointOf, run, traceStep } from './model';
import { stateText } from './scene';

export interface SandboxState {
  seed: number;
  a: number;
  c: number;
  /** Kroki z suwaka. */
  steps: number;
  /** Kroki dołożone akcją „100 kroków naraz”. */
  extra: number;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback);
const total = (s: SandboxState): number => s.steps + s.extra;
const statesOf = (s: SandboxState): number[] => run(s.seed, total(s), s.a, s.c);
const cycle = (s: SandboxState) => cycleOf(s.seed, s.a, s.c);
const stany = (n: number): string => fmtCount(n, 'stan', 'stany', 'stanów');

const SB_CAM = { mode: 'ortho' as const, position: [0, 0, 30] as [number, number, number], target: [0, 0, 0] as [number, number, number], viewHeight: 23, viewWidth: 25 };
const MAP = { x0: -11.2, y0: 8.6, pitch: 1.0, size: 0.84 };
const TAIL = { x0: -0.4, pitch: 1.25, y: 7.3, bots: 8.4, points: 6.25, title: 9.75, n: 10 };
const HIST = { x0: -9.9, pitch: 2.2, w: 1.6, base: -9.6, maxH: 4.6 };

function scene(s: SandboxState): SceneSpec {
  const states = statesOf(s);
  const n = states.length;
  const cyc = cycle(s);
  const visited = new Set<number>([s.seed, ...states]);
  const current = states[n - 1];
  /** Powtórka widoczna na taśmie: stan początku pętli pojawił się drugi raz. */
  const repeated = cyc.cycleLength !== null && n >= cyc.tailLength + cyc.cycleLength ? cyc.firstRepeat : null;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'mapa-t', pos: [MAP.x0 - 0.5, MAP.y0 + 1.15, 0], text: 'mapa stanów: rząd = punkt', style: 'title', anchor: 'left', keepLit: true },
  ];
  for (let x = 0; x < STATES; x++) {
    const col = x % POINTS;
    const row = Math.floor(x / POINTS);
    const pos: [number, number, number] = [MAP.x0 + col * MAP.pitch, MAP.y0 - row * MAP.pitch, 0];
    const seen = visited.has(x);
    const color = x === current ? 'accent' : x === repeated ? 'orange' : seen ? 'blueSoft' : 'grid';
    const tags = x === repeated ? ['powtorka'] : seen ? ['odwiedzone'] : ['nieodwiedzone'];
    blocks.push({ key: `m-${x}`, pos, size: [MAP.size, MAP.size, 0.2], color, opacity: seen ? 1 : 0.35, tags, info: `stan ${stateText(x)}${seen ? '' : ': nie pojawił się'}` });
    labels.push({ key: `m-v-${x}`, pos: [pos[0], pos[1], 0.3], text: stateText(x), style: 'muted', tags, opacity: seen ? 1 : 0.6 });
  }
  // ostatnie stany taśmy
  const tail = states.slice(-TAIL.n);
  const first = n - tail.length;
  labels.push({ key: 'tasma-t', pos: [TAIL.x0 - 0.6, TAIL.title, 0], text: 'ostatnie stany taśmy', style: 'title', anchor: 'left', keepLit: true });
  tail.forEach((x, i) => {
    const px = TAIL.x0 + i * TAIL.pitch;
    const isLast = first + i === n - 1;
    blocks.push({ key: `t-${i}`, pos: [px, TAIL.y, 0], size: [1.05, 1.05, 0.2], color: isLast ? 'accent' : x === repeated ? 'orange' : 'blueSoft', tags: ['tasma'], info: `bot ${fmtInt(first + i + 1)}: stan ${stateText(x)}` });
    labels.push({ key: `t-v-${i}`, pos: [px, TAIL.y, 0.3], text: stateText(x), style: 'normal', tags: ['tasma'] });
    labels.push({ key: `t-b-${i}`, pos: [px, TAIL.bots, 0], text: fmtInt(first + i + 1), style: 'muted' });
    labels.push({ key: `t-p-${i}`, pos: [px, TAIL.points, 0], text: fmtInt(pointOf(x)), style: 'muted', tags: ['punkt'] });
  });
  const per = cyc.cycleLength ?? 0;
  labels.push({ key: 'okres', pos: [TAIL.x0 - 0.6, 4.6, 0], text: `okres z ziarna ${fmtInt(s.seed)}: ${stany(per)}`, style: 'value', color: per < STATES ? 'orange' : 'blue', anchor: 'left', tags: ['powtorka'] });
  labels.push({
    key: 'petla',
    pos: [TAIL.x0 - 0.6, 3.4, 0],
    text: cyc.tailLength > 0 ? `powtórka zaczyna się od stanu ${stateText(cyc.firstRepeat ?? 0)}, po ${fmtCount(cyc.tailLength, 'kroku', 'krokach', 'krokach')}` : `powtórka zaczyna się od ziarna ${fmtInt(s.seed)}`,
    style: 'muted',
    anchor: 'left',
    tags: ['powtorka'],
  });
  // histogram punktów
  const counts = pointCounts(states);
  const top = Math.max(1, ...counts);
  const bars: BlockItem[] = [];
  labels.push({ key: 'h-t', pos: [-11.7, HIST.base + HIST.maxH + 1.6, 0], text: `punkty ${fmtInt(n)} ${n === 1 ? 'bota' : 'botów'}: trafienia`, style: 'title', anchor: 'left', keepLit: true });
  counts.forEach((c, p) => {
    const h = Math.max(0.001, (c / top) * HIST.maxH);
    const x = HIST.x0 + p * HIST.pitch;
    bars.push({ key: `h-${p}`, pos: [x, HIST.base + h / 2, 0], size: [HIST.w, h, 0.2], color: 'blue', tags: ['histogram'], info: `punkt ${fmtInt(p)}: ${fmtInt(c)}` });
    labels.push({ key: `h-v-${p}`, pos: [x, HIST.base + h + 0.45, 0], text: fmtInt(c), style: 'muted', tags: ['histogram'] });
    labels.push({ key: `h-p-${p}`, pos: [x, HIST.base - 0.6, 0], text: fmtInt(p), style: 'muted', tags: ['punkt'] });
  });
  const fairY = HIST.base + (n / POINTS / top) * HIST.maxH;
  const lines: LineSeries[] = [
    { key: 'os', points: [[HIST.x0 - HIST.pitch / 2, HIST.base, 0.1], [HIST.x0 + (POINTS - 0.5) * HIST.pitch, HIST.base, 0.1]], color: 'ink', width: 1.5 },
    { key: 'poziom', points: [[HIST.x0 - HIST.pitch / 2, fairY, 0.25], [HIST.x0 + (POINTS - 0.5) * HIST.pitch, fairY, 0.25]], color: 'accent', width: 2, dashed: true, tags: ['poziom'] },
  ];
  return {
    camera: SB_CAM,
    actors: [
      { kind: 'blocks', id: 'mapa', shape: 'box', items: blocks },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'linie', series: lines },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: `Mapa: niebieskie stany już się pojawiły, bieżący ma kolor wyróżnienia${repeated !== null ? ', pomarańczowy — stan, od którego ciąg się powtarza' : ''}. Przerywana kreska nad histogramem: równy podział.`,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'ziarno', label: 'Ziarno', kind: 'slider', default: SEED, min: 0, max: STATES - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'a', label: 'Mnożnik', kind: 'slider', default: MULT, min: 1, max: STATES - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'c', label: 'Przyrost', kind: 'slider', default: INC, min: 0, max: STATES - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'kroki', label: 'Liczba kroków', kind: 'slider', default: SANDBOX.steps, min: 1, max: SANDBOX.maxSteps, step: 1, format: (v) => fmtInt(v) },
  ],
  intro: `Przepis: nowy stan = dwie ostatnie cyfry (mnożnik × stan + przyrost), punkt = cyfra dziesiątek. Zmieniaj ziarno i patrz, jak inny pierwszy stan daje inną taśmę. Potem zmień przepis: na przykład mnożnik ${fmtInt(SHORT.mult)} i przyrost ${fmtInt(SHORT.inc)} dają z ziarna ${fmtInt(SEED)} okres ${stany(cycleOf(SEED, SHORT.mult, SHORT.inc).cycleLength ?? 0)}, a mapa pokazuje, ilu stanów ciąg nigdy nie odwiedzi. Dlaczego tak się dzieje, wyjaśnia lekcja 4.4.`,
  init(env) {
    return {
      seed: num(env.params.ziarno, SEED),
      a: num(env.params.a, MULT),
      c: num(env.params.c, INC),
      steps: num(env.params.kroki, SANDBOX.steps),
      extra: 0,
    };
  },
  view: (s) => scene(s),
  readouts(s): Readout[] {
    const states = statesOf(s);
    const x = states[states.length - 1];
    const per = cycle(s).cycleLength ?? 0;
    const distinct = new Set(states).size;
    const counts = pointCounts(states);
    return [
      { label: 'kroki', text: fmtInt(states.length), value: states.length },
      { label: 'bieżący stan', text: stateText(x), value: x, tag: 'tasma' },
      { label: 'punkt (cyfra dziesiątek)', text: fmtInt(pointOf(x)), value: pointOf(x), tag: 'punkt' },
      { label: `okres z ziarna ${fmtInt(s.seed)}`, text: stany(per), strong: true, tag: 'powtorka' },
      { label: 'różne stany na taśmie', text: `${fmtInt(distinct)} z ${fmtInt(STATES)}`, tag: 'odwiedzone' },
      { label: 'trafienia w punkt: najmniej / najwięcej', text: `${fmtInt(Math.min(...counts))} / ${fmtInt(Math.max(...counts))}`, tag: 'histogram' },
    ];
  },
  formulas(s): LiveFormula[] {
    const states = statesOf(s);
    const n = states.length;
    const from = n >= 2 ? states[n - 2] : s.seed;
    const tr = traceStep(from, s.a, s.c);
    const raw = { label: 'wynik rachunku', value: tr.raw, text: fmtInt(tr.raw), tag: 'przepis' };
    return [
      {
        result: raw,
        expr: [{ label: 'mnożnik', value: s.a, text: fmtInt(s.a) }, '×', { label: n >= 2 ? 'poprzedni stan' : 'ziarno', value: from, text: fmtInt(from), tag: 'tasma' }, '+', { label: 'przyrost', value: s.c, text: fmtInt(s.c) }],
      },
      { result: { label: 'bieżący stan', value: tr.to, text: fmtInt(tr.to), tag: 'tasma' }, expr: ['dwie ostatnie cyfry (', raw, ')'] },
      {
        result: { label: 'udział stanów odwiedzonych', value: new Set(states).size / STATES, text: fmtFixed(new Set(states).size / STATES, 2), tag: 'odwiedzone' },
        expr: [{ label: 'różne stany na taśmie', value: new Set(states).size, text: fmtInt(new Set(states).size), tag: 'odwiedzone' }, '/', { label: 'liczba możliwych stanów', value: STATES, text: fmtInt(STATES) }],
      },
    ];
  },
  actions: [
    {
      id: 'sto-krokow',
      label: `${fmtInt(SANDBOX.burst)} kroków naraz`,
      *run(start) {
        for (let done = SANDBOX.chunk; done < SANDBOX.burst; done += SANDBOX.chunk) {
          yield { ...start, extra: start.extra + done };
        }
        return { ...start, extra: start.extra + SANDBOX.burst };
      },
    },
  ],
};
