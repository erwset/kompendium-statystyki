/**
 * Lekcja 8.F3 — pułapki: (1) „policzę cztery miary i wezmę najmniejsze p”, (2) „tasowanie nie ma założeń, więc tasuję dni”.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { pearson } from '../../stats/describe';
import {
  ALPHA, BEST_OF, DAYS, N, OFFLINE, OFFLINE_WORLDS, STREAM_TRAP1, STREAM_TRAP2, TRAP_CHUNK, TRAP_K, TRAP_WORLDS, WALK_PAIRS, WALK_SHUFFLES, addTrapWorld, changes, shuffleP, trapWorldPs, walkPair, walkRates,
  type TrapCounts, type WalkPair,
} from './model';

const CAM = flatCamera(16, 10.8, [0, 0, 0]);

// ───────────────────────────── pułapka 1: najlepsza z wielu miar ─────────────────────────────

interface BestState {
  counts: TrapCounts | null;
}

const BAR_NAMES = ['jedna miara', `najlepsza z ${fmtInt(BEST_OF[0])}`, `najlepsza z ${fmtInt(BEST_OF[1])}`];
const SCALE_MAX = 0.25;

function rates(c: TrapCounts | null): number[] {
  if (!c || c.done === 0) return [0, 0, 0];
  return [c.one / c.done, c.four / c.done, c.six / c.done];
}

/** Słupki odsetków na tle progu (wspólne dla obu pułapek). */
function bars(id: string, names: string[], values: number[], shown: boolean, title: string): ActorSpec[] {
  const base = -3.3;
  const hOf = (v: number): number => (Math.min(v, SCALE_MAX) / SCALE_MAX) * 6;
  const xs = names.map((_, i) => (i - (names.length - 1) / 2) * 4.4);
  const items: BlockItem[] = values.map((v, i) => ({ key: `b${i}`, pos: [xs[i], base + Math.max(hOf(v), 0.001) / 2, 0], size: [2.6, Math.max(hOf(v), 0.001), 0.1], color: v > ALPHA * 1.4 ? 'orange' : 'blue', opacity: shown ? 1 : 0 }));
  const labels: LabelItem[] = [
    ...names.map((n, i) => ({ key: `n${i}`, pos: [xs[i], base - 0.45, 0] as [number, number, number], text: n, style: 'normal' as const, anchor: 'center' as const })),
    ...values.map((v, i) => ({ key: `v${i}`, pos: [xs[i], base + hOf(v) + 0.45, 0] as [number, number, number], text: fmtPct(v, 1), style: 'value' as const, anchor: 'center' as const, opacity: shown ? 1 : 0 })),
    { key: 'prog', pos: [xs[xs.length - 1] + 1.5, base + hOf(ALPHA) + 0.3, 0], text: `próg ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left' },
    { key: 'tytul', pos: [0, 4.6, 0], text: title, style: 'title', anchor: 'center', keepLit: true },
  ];
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-prog`, series: [{ key: 'p', points: [[xs[0] - 1.6, base + hOf(ALPHA), 0.1], [xs[xs.length - 1] + 1.5, base + hOf(ALPHA), 0.1]], color: 'ink', width: 2, dashed: true }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

function* runBest(st: BestState, env: Env): Generator<BestState, BestState, void> {
  const rng = env.rng(STREAM_TRAP1);
  let c: TrapCounts = { done: 0, one: 0, four: 0, six: 0 };
  for (let i = 0; i < TRAP_WORLDS; i++) {
    c = addTrapWorld(c, trapWorldPs(rng));
    if ((i + 1) % TRAP_CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...st, counts: c };
  }
  return { ...st, counts: c };
}

export const bestAction = { id: 'swiaty-4', label: `${fmtInt(TRAP_WORLDS)} światów bez związku`, run: runBest, progress: (st: BestState) => (st.counts ? st.counts.done / TRAP_WORLDS : 0) };

const bestDemo: Demo<BestState> = {
  params: [],
  intro: `Każdy świat: ${fmtInt(N)} sesji w pozycjach z kroków, czas klatki z czystego szumu — pozycja nie ma znaczenia. Liczymy sześć miar wzorami (Pearson, Spearman, Kendall, eta kwadrat po ${TRAP_K.map((k) => fmtInt(k)).join(', ')} odcinkach); wzory dają tu prawie to samo co tasowanie, a nie wymagają tasowania w każdym ze światów.`,
  init: () => ({ counts: null }),
  view: (s) => ({
    camera: CAM,
    actors: bars('p1', BAR_NAMES, rates(s.counts), s.counts !== null, s.counts ? `fałszywe alarmy w ${fmtInt(s.counts.done)} światach bez związku` : `kliknij „${fmtInt(TRAP_WORLDS)} światów bez związku”`),
    caption: 'Jedna miara ustalona z góry trzyma próg; najlepsza z kilku — nie.',
  }),
  readouts: (s): Readout[] => {
    const r = rates(s.counts);
    return [
      { label: `jedna miara (eta kwadrat, ${fmtInt(TRAP_K[0])} odcinków)`, text: s.counts ? fmtPct(r[0], 1) : '—', value: r[0] },
      { label: `najmniejsze p z ${fmtInt(BEST_OF[0])} miar`, text: s.counts ? fmtPct(r[1], 1) : '—', value: r[1], strong: true },
      { label: `najmniejsze p z ${fmtInt(BEST_OF[1])} miar`, text: s.counts ? fmtPct(r[2], 1) : '—', value: r[2], strong: true },
    ];
  },
  actions: [bestAction],
};

// ───────────────────────────── pułapka 2: tasowanie dni dwóch dryfujących szeregów ─────────────────────────────

interface WalkState {
  diff: boolean;
  pair: WalkPair;
  a: number[];
  b: number[];
  r: number;
  p: number;
  many: { levels: number; changes: number } | null;
}

const walkDemo: Demo<WalkState> = {
  params: [{ id: 'zmiany', label: 'zmiany dzień do dnia zamiast poziomów', kind: 'toggle', default: false }],
  intro: `Dwa niezależne szeregi po ${fmtInt(DAYS)} dni: liczba graczy online i średni czas klatki. Każdy dryfuje powoli (sąsiednie dni są do siebie podobne), ale jeden nie ma nic wspólnego z drugim. Inna para: pole „Ziarno” pod sceną.`,
  init: (env) => {
    const r0 = env.rng(STREAM_TRAP2);
    const pair = walkPair(r0.fork());
    const diff = env.params.zmiany === true;
    const a = diff ? changes(pair.players) : pair.players;
    const b = diff ? changes(pair.frame) : pair.frame;
    return { diff, pair, a, b, r: pearson(a, b), p: shuffleP(a, b, r0.fork()), many: null };
  },
  view: (s) => {
    const x0 = -7;
    const x1 = 7;
    const sx = (i: number, n: number): number => x0 + ((x1 - x0) * i) / (n - 1);
    const series = (vals: number[], lo: number, hi: number) => {
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      return vals.map((v, i) => [sx(i, vals.length), lo + ((v - mn) / (mx - mn || 1)) * (hi - lo), 0] as [number, number, number]);
    };
    const n = s.a.length;
    return {
      camera: CAM,
      actors: [
        { kind: 'lines', id: 'p2-szeregi', series: [
          { key: 'a', points: series(s.a, 1.0, 3.6), color: 'blue', width: 2.5 },
          { key: 'b', points: series(s.b, -2.6, 0.0), color: 'orange', width: 2.5 },
        ] },
        { kind: 'axis', id: 'p2-os', from: [x0, -3.2, 0], to: [x1, -3.2, 0], ticks: axisTicks([1, n], 4, (v) => fmtInt(v)), title: 'dzień' },
        { kind: 'labels', id: 'p2-podpisy', items: [
          { key: 'a', pos: [x0, 3.95, 0], text: s.diff ? 'gracze online: zmiana z dnia na dzień' : 'gracze online', style: 'normal', color: 'blue', anchor: 'left' },
          { key: 'b', pos: [x0, 0.35, 0], text: s.diff ? 'czas klatki: zmiana z dnia na dzień' : 'czas klatki (ms)', style: 'normal', color: 'orange', anchor: 'left' },
          { key: 'r', pos: [x1, 4.75, 0], text: `r = ${fmtFixed(s.r, 2)}, p z tasowania dni = ${fmtP(s.p)}`, style: 'value', color: 'accent', anchor: 'right' },
        ] },
      ],
      caption: s.diff ? 'Zmiany z dnia na dzień: sąsiednie dni już nie są do siebie podobne, więc tasowanie jest uczciwe.' : 'Poziomy: oba szeregi dryfują, więc łatwo „idą w parze” przez przypadek.',
    };
  },
  readouts: (s): Readout[] => {
    const out: Readout[] = [
      { label: 'korelacja r', text: fmtFixed(s.r, 2), value: s.r, strong: true },
      { label: `wartość p z ${fmtInt(WALK_SHUFFLES)} tasowań dni`, text: fmtP(s.p), value: s.p, strong: true },
    ];
    if (s.many) out.push(
      { label: `alarmy w ${fmtInt(WALK_PAIRS)} parach — poziomy`, text: fmtPct(s.many.levels), value: s.many.levels },
      { label: `alarmy w ${fmtInt(WALK_PAIRS)} parach — zmiany dzień do dnia`, text: fmtPct(s.many.changes), value: s.many.changes },
    );
    return out;
  },
  actions: [
    {
      id: 'pary',
      label: `${fmtInt(WALK_PAIRS)} par szeregów: odsetek alarmów`,
      run: function* (st, env) {
        yield st;
        return { ...st, many: walkRates(env.rng(STREAM_TRAP2 + 100)) };
      },
    },
  ],
};

export const traps: Trap[] = [
  {
    id: 'najlepsza-miara',
    title: 'Wezmę miarę z najmniejszym p',
    claim: '„Policzę cztery miary i wezmę tę z najmniejszym p — każda jest uczciwa, więc najlepsza też.”',
    body: `Każda miara osobno daje ${fmtPct(ALPHA)} fałszywych alarmów w świecie bez związku. „Najmniejsze p z czterech” alarmuje częściej: miary są do siebie podobne, więc nie ${fmtInt(BEST_OF[0])} × ${fmtPct(ALPHA)}, ale wciąż za dużo — w obliczeniu na ${fmtInt(OFFLINE_WORLDS)} światach ok. ${fmtPct(OFFLINE.four, 1)} przy czterech miarach (Pearson, Spearman, Kendall, eta kwadrat po ${fmtInt(TRAP_K[0])} odcinkach) i ${fmtPct(OFFLINE.six, 1)} przy sześciu (plus eta kwadrat po ${fmtInt(TRAP_K[1])} i ${fmtInt(TRAP_K[2])} odcinkach). Miarę wybieramy przed spojrzeniem w dane, a gdy chcemy kilku — poprawiamy na wiele porównań.`,
    watch: `Kliknij „${fmtInt(TRAP_WORLDS)} światów bez związku” i porównaj trzy słupki z progiem ${fmtPct(ALPHA)}.`,
    demo: bestDemo,
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
  {
    id: 'tasowanie-dni',
    title: 'Tasowanie nie ma założeń, więc tasuję dni',
    claim: '„Permutacja działa zawsze, więc tasuję dni dwóch szeregów i mam uczciwe p.”',
    body: `Tasowanie zakłada, że wiersze są wymienialne. Dwa szeregi, które powoli dryfują (liczba graczy online i czas klatki przez ${fmtInt(DAYS)} dni), mają sąsiednie dni podobne do siebie: tasowanie traktuje je jak niezależne. Dwa zupełnie niezwiązane dryfy często dają „istotną” korelację — w obliczeniu na ${fmtInt(OFFLINE_WORLDS)} parach wzór alarmował w ${fmtPct(OFFLINE.walks)} par, a po zamianie na zmiany dzień do dnia tylko w ${fmtPct(OFFLINE.changes)}. Przy części ziaren korelacja w pokazie wyjdzie mała — dlatego akcja liczy wiele par naraz.`,
    watch: `Spójrz na r i p z tasowania dni, włącz „zmiany dzień do dnia”, potem kliknij „${fmtInt(WALK_PAIRS)} par szeregów”.`,
    demo: walkDemo,
    fix: { lessonId: '8.G2', text: 'sąsiednie pomiary szeregu i testy dla szeregów' },
  },
];

