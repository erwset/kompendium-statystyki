/**
 * Lekcja 8.G1 — pułapki: (1) „pięć przycięć z rzędu — to nie może być przypadek”, (2) „test nie odrzucił, więc niezależne”.
 */
import { fmtCount, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { ALPHA, N, N_CLIP, N_SMOOTH, P_USUAL, SEQ, STREAM_TRAP1, STREAM_TRAP2, TRAP2_STICKY, TRAP2_WORLDS, countRuns, drawEntries, exactP01, longestRun, longestRunDist, shuffled } from './model';
import { entryGrid } from './sandbox';

const CAM = flatCamera(22, 12, [0, 0.4, 0]);
const ROW = { x0: -9, x1: 9, y1: 4.9, maxCols: 40 };

// ───────────────────────────── pułapka 1: najdłuższa seria ─────────────────────────────

const T1_SHUFFLES = 20_000;
const T1_EVENINGS = 100;
const T1_CHUNK = 10;
const LONG = 5;
const MAX_BAR = 8;
const EXACT_LONGEST = longestRunDist(N_CLIP, N_SMOOTH);
const exactAtLeast = (k: number): number => EXACT_LONGEST.slice(k).reduce((a, b) => a + b, 0);
/** Dwie najczęstsze długości najdłuższej serii (rosnąco) i ich łączna szansa. */
export const TOP2 = EXACT_LONGEST.map((p, k) => ({ p, k })).sort((a, b) => b.p - a.p).slice(0, 2).map((e) => e.k).sort((a, b) => a - b);
const EXACT_TOP = TOP2.reduce((s, k) => s + EXACT_LONGEST[k], 0);

interface LongState {
  /** Udziały najdłuższej serii 0…MAX_BAR (ostatni = MAX_BAR i więcej) z 20 000 tasowań. */
  big: number[];
  /** Liczniki z akcji „100 wieczorów” (null przed akcją). */
  few: number[] | null;
  evening: number[];
}

const bucket = (L: number): number => Math.min(L, MAX_BAR);

const longDemo: Demo<LongState> = {
  intro: `Każdy wieczór to te same ${fmtInt(N_CLIP)} przycięć i ${fmtCount(N_SMOOTH, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')} w losowej kolejności. Słupki: najdłuższa seria przycięć w ${fmtInt(T1_SHUFFLES)} takich wieczorach; akcja dokłada ${fmtInt(T1_EVENINGS)} nowych wieczorów jeden po drugim.`,
  params: [],
  init: (env) => {
    const rng = env.rng(STREAM_TRAP1);
    const counts = new Array<number>(MAX_BAR + 1).fill(0);
    for (let i = 0; i < T1_SHUFFLES; i++) counts[bucket(longestRun(shuffled(SEQ, rng)))]++;
    return { big: counts.map((c) => c / T1_SHUFFLES), few: null, evening: shuffled(SEQ, rng) };
  },
  view: (s) => {
    const shares = s.few ? s.few.map((c) => c / Math.max(1, s.few!.reduce((a, b) => a + b, 0))) : s.big;
    const base = -3.4;
    const H = 6;
    const peak = Math.max(...shares, 1e-9);
    const items: BlockItem[] = [];
    const labels: LabelItem[] = [];
    for (let k = 1; k <= MAX_BAR; k++) {
      const x = -8 + (k - 1) * (16 / (MAX_BAR - 1));
      const h = Math.max((shares[k] / peak) * H, 0.001);
      items.push({ key: `b${k}`, pos: [x, base + h / 2, 0], size: [1.4, h, 0.05], color: k >= LONG ? 'accent' : 'blueSoft', tags: k >= LONG ? ['dluga'] : [] });
      labels.push({ key: `k${k}`, pos: [x, base - 0.5, 0], text: k === MAX_BAR ? `${fmtInt(k)}+` : fmtInt(k), style: 'muted', anchor: 'center' });
      labels.push({ key: `v${k}`, pos: [x, base + h + 0.35, 0], text: fmtPct(shares[k]), style: 'value', anchor: 'center', opacity: shares[k] > 0 ? 1 : 0 });
    }
    const atLeast = shares.slice(LONG).reduce((a, b) => a + b, 0);
    const g = entryGrid(s.evening, ROW, 'wieczor');
    labels.push(
      { key: 'row', pos: [ROW.x0, ROW.y1 + 0.5, 0], text: `jeden losowy wieczór: najdłuższa seria przycięć ${fmtInt(longestRun(s.evening))}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'axis', pos: [0, base - 1.2, 0], text: 'najdłuższa seria przycięć w wieczorze (wejścia)', style: 'muted', anchor: 'center' },
      { key: 'five', pos: [9.6, 2.9, 0], text: `co najmniej ${fmtInt(LONG)}: ${fmtPct(atLeast, 1)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['dluga'] },
    );
    return {
      camera: CAM,
      actors: [
        { kind: 'blocks', id: g.id, shape: 'box', items: g.actor },
        { kind: 'blocks', id: 'najdluzsza', shape: 'box', items },
        { kind: 'labels', id: 'p1-podpisy', items: labels },
      ],
      caption: s.few ? `Najdłuższa seria w ${fmtCount(s.few.reduce((a, b) => a + b, 0), 'wieczorze', 'wieczorach', 'wieczorach')} z akcji.` : `Najdłuższa seria w ${fmtInt(T1_SHUFFLES)} losowych wieczorach.`,
    };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: `co najmniej ${fmtInt(LONG)} z rzędu (${fmtInt(T1_SHUFFLES)} tasowań)`, text: fmtPct(s.big.slice(LONG).reduce((a, b) => a + b, 0), 1), strong: true },
      { label: 'naprawdę (rachunek dokładny)', text: fmtPct(exactAtLeast(LONG), 1) },
    ];
    if (s.few) {
      const n = s.few.reduce((a, b) => a + b, 0);
      out.push({ label: `wieczory z serią co najmniej ${fmtInt(LONG)}`, text: `${fmtInt(s.few.slice(LONG).reduce((a, b) => a + b, 0))} z ${fmtInt(n)}` });
    }
    return out;
  },
  actions: [
    {
      id: 'wieczory',
      label: `${fmtInt(T1_EVENINGS)} losowych wieczorów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP1 + 100);
        const few = new Array<number>(MAX_BAR + 1).fill(0);
        let evening = s.evening;
        for (let i = 0; i < T1_EVENINGS; i++) {
          evening = shuffled(SEQ, rng);
          few[bucket(longestRun(evening))]++;
          if ((i + 1) % T1_CHUNK === 0 && i + 1 < T1_EVENINGS) yield { ...s, few: [...few], evening };
        }
        return { ...s, few, evening };
      },
      progress: (s) => (s.few ? s.few.reduce((a, b) => a + b, 0) / T1_EVENINGS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: brak alarmu ≠ niezależność ─────────────────────────────

interface StickyState {
  sticky: number;
  example: number[];
  worlds: { done: number; alarms: number } | null;
}

const stickyDemo: Demo<StickyState> = {
  intro: `Świat z zarażaniem: ${fmtInt(N)} wejść, średnio ${fmtPct(P_USUAL)} przycięć, ale po przycięciu następne przychodzi z szansą z suwaka (${fmtNum(P_USUAL, 1)} = niezależne). Puść ${fmtInt(TRAP2_WORLDS)} światów i policz, jak często test serii alarmuje (p < ${fmtNum(ALPHA, 2)}).`,
  params: [{ id: 'sticky', label: 'lepkość: szansa przycięcia zaraz po przycięciu', kind: 'slider', default: TRAP2_STICKY[1], values: TRAP2_STICKY, format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const sticky = Number(env.params.sticky);
    return { sticky, example: drawEntries({ n: N, p: P_USUAL, sticky, alternate: false, d: 0 }, env.rng(STREAM_TRAP2)), worlds: null };
  },
  view: (s) => {
    const g = entryGrid(s.example, ROW, 'swiat');
    const labels: LabelItem[] = [
      { key: 'row', pos: [ROW.x0, ROW.y1 + 0.5, 0], text: `przykładowy świat: ${fmtCount(countRuns(s.example), 'seria', 'serie', 'serii')}, p = ${fmtP(exactP01(s.example))}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'legend', pos: [ROW.x0, g.bottom - 0.6, 0], text: 'pomarańczowe: przycięcie · niebieskie: gładko', style: 'muted', anchor: 'left' },
    ];
    const items: BlockItem[] = [];
    if (s.worlds) {
      const rate = s.worlds.alarms / Math.max(1, s.worlds.done);
      const h = Math.max(rate * 6, 0.001);
      items.push({ key: 'alarm', pos: [-5, -3.6 + h / 2, 0], size: [2.4, h, 0.05], color: 'accent' }, { key: 'cisza', pos: [-1.5, -3.6 + (6 - h) / 2, 0], size: [2.4, Math.max(6 - h, 0.001), 0.05], color: 'blueSoft' });
      labels.push(
        { key: 'alarm', pos: [-5, -4.2, 0], text: `alarm ${fmtPct(rate, 1)}`, style: 'value', color: 'accent', anchor: 'center' },
        { key: 'cisza', pos: [-1.5, -4.2, 0], text: 'brak alarmu', style: 'muted', anchor: 'center' },
        { key: 'done', pos: [1.2, -1, 0], text: `${fmtInt(s.worlds.done)} światów`, style: 'value', anchor: 'left' },
      );
    }
    return { camera: CAM, actors: [{ kind: 'blocks', id: g.id, shape: 'box', items: g.actor }, { kind: 'blocks', id: 'alarmy', shape: 'box', items }, { kind: 'labels', id: 'p2-podpisy', items: labels }], caption: Math.abs(s.sticky - P_USUAL) < 1e-9 ? 'Wejścia niezależne: każdy alarm to fałszywy alarm.' : 'Każdy świat ma zarażanie, a test często milczy.' };
  },
  readouts: (s) => {
    const out: Readout[] = [{ label: 'lepkość', text: fmtNum(s.sticky, 1) }];
    if (s.worlds) out.push({ label: 'odsetek alarmów', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP2_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP2 + 100);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < TRAP2_WORLDS; i++) {
          const alarm = exactP01(drawEntries({ n: N, p: P_USUAL, sticky: s.sticky, alternate: false, d: 0 }, rng)) < ALPHA;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0) };
          if ((i + 1) % 50 === 0 && i + 1 < TRAP2_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP2_WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.G1-t1',
    title: 'Pięć przycięć z rzędu',
    claim: `„${fmtInt(LONG)} przycięć z rzędu — to nie może być przypadek.”`,
    body: `Długa seria sama w sobie nie jest dowodem. Gdy ${fmtInt(N_CLIP)} przycięć z ${fmtInt(N)} wejść ułożyć losowo, najdłuższa seria przycięć ma zwykle ${fmtInt(TOP2[0])} albo ${fmtInt(TOP2[1])} wejścia (razem ${fmtPct(EXACT_TOP)} ułożeń), a seria co najmniej ${fmtInt(LONG)} zdarza się w ${fmtPct(exactAtLeast(LONG), 1)} ułożeń, czyli mniej więcej raz na ${fmtCount(Math.round(1 / exactAtLeast(LONG)), 'wieczór', 'wieczory', 'wieczorów')}. Patrząc na jeden wieczór i szukając „czegoś dziwnego”, prawie zawsze coś znajdziemy — to [[złudzenie gracza]] od drugiej strony.`,
    watch: `Puść ${fmtInt(T1_EVENINGS)} losowych wieczorów: seria co najmniej ${fmtInt(LONG)} pojawia się co kilka wieczorów, choć kolejność jest czysto losowa.`,
    demo: longDemo,
    fix: { lessonId: '2.1', text: 'Złudzenie gracza i serie w losowych ciągach.' },
  },
  {
    id: '8.G1-t2',
    title: 'Brak alarmu to niezależność',
    claim: '„Test nie odrzucił, więc przycięcia są niezależne.”',
    body: `Brak alarmu to brak dowodu, a nie dowód braku. Przy ${fmtInt(N)} wejściach test serii słabo widzi umiarkowane zarażanie: gdy po przycięciu następne przychodzi z szansą ${fmtNum(TRAP2_STICKY[1], 1)} zamiast ${fmtNum(P_USUAL, 1)}, alarm pada w mniej niż co piątym świecie; dopiero przy ${fmtNum(TRAP2_STICKY[3], 1)} — w większości. Mała [[moc testu]] znaczy: cisza niewiele mówi.`,
    watch: `Przesuwaj lepkość (${TRAP2_STICKY.map((v) => fmtNum(v, 1)).join(' / ')}) i za każdym razem puść ${fmtInt(TRAP2_WORLDS)} światów.`,
    demo: stickyDemo,
    fix: { lessonId: '7.3', text: 'Moc testu: ile danych trzeba, żeby zobaczyć efekt.' },
  },
];
