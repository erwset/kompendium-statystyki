/**
 * Lekcja 6.9 — pułapki (sceny płaskie, kamera ortograficzna):
 *   1. „milion wierszy, więc niepewność mikroskopijna” — 100 badań z prawdy, przedział po wierszach albo po sesjach,
 *   2. „bootstrap da przedział dla najgorszej sesji” — maksimum z 30 sesji i najdłuższa sesja tygodnia,
 *   3. „blok to blok — wezmę po 5 minut” — suwak długości bloku i odczyt odchylenia obok prawdy.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  ANCHOR,
  B,
  BLOCKS,
  CALC_B,
  G,
  LEVEL,
  M,
  MAX_N,
  MINUTES,
  SERIES_LEVEL,
  STREAM_BLOCK,
  STREAM_MAX,
  STREAM_MIN,
  STREAM_SERIES,
  TRIES,
  TRUE_MEAN,
  blockBoot,
  blocksPerDraw,
  containChance,
  coverOne,
  drawMinutes,
  firstBlockStarts,
  hitsOf,
  maxCase,
  rowSeA,
  sdOf,
  trueSeA,
  type Interval,
  type MaxCase,
} from './model';
import { B_BIN, B_DOMAIN, blokow, compose, histPair, maxScene, minut, ms, prob, seriesParts, sesji, smallScene, zLosowan } from './scene';

// ───────────────────────────── 1. tysiące wierszy ─────────────────────────────

const T1_M = [M, 2 * M, 4 * M];
/** Losowań bootstrapu w każdym ze 100 badań pokazu. */
export const T1_B = 200;
const STREAM_T1 = 31;
const T1_DOMAIN: [number, number] = [16, 24];

export interface CoverState {
  unit: 'wiersz' | 'sesja';
  m: number;
  intervals: Interval[];
}

const pickM = (v: unknown): number => (typeof v === 'number' && T1_M.includes(v) ? v : M);

const coverDemo: Demo<CoverState> = {
  params: [
    {
      id: 'unit',
      label: 'Co losuje bootstrap',
      kind: 'choice',
      default: 'wiersz',
      options: [
        { value: 'wiersz', label: 'pojedyncze wiersze' },
        { value: 'sesja', label: 'całe sesje' },
      ],
    },
    { id: 'm', label: 'Próbek na sesję', kind: 'slider', default: M, values: T1_M, format: (v) => fmtInt(v) },
  ],
  intro: `Każde badanie to ${sesji(G)} z prawdziwej Areny. Akcja robi ${fmtInt(TRIES)} takich badań i w każdym przedział bootstrapowy ${fmtInt(LEVEL)}% (${zLosowan(T1_B)}).`,
  init(env) {
    return { unit: env.params.unit === 'sesja' ? 'sesja' : 'wiersz', m: pickM(env.params.m), intervals: [] };
  },
  actions: [
    {
      id: 'sto',
      label: `${prob(TRIES)} z prawdy`,
      *run(s, env) {
        const parent = env.rng(STREAM_T1);
        let intervals: Interval[] = [];
        for (let k = 0; k < TRIES; k++) {
          intervals = [...intervals, coverOne(parent.fork(), s.unit, T1_B, s.m)];
          if (k < TRIES - 1) yield { ...s, intervals };
        }
        return { ...s, intervals };
      },
      progress: (s) => s.intervals.length / TRIES,
    },
  ],
  view(s): SceneSpec {
    const n = s.intervals.length;
    const title =
      n === 0
        ? `${sesji(G)} × ${fmtInt(s.m)} próbek: kliknij akcję pod sceną`
        : `po ${s.unit === 'wiersz' ? 'wierszach' : 'sesjach'}: objęło prawdę ${fmtInt(hitsOf(s.intervals))} z ${fmtInt(n)}`;
    return smallScene(
      s.intervals,
      TRUE_MEAN,
      title,
      `prawda: ${ms(TRUE_MEAN)}`,
      'Każda pozioma kreska to przedział z jednego nowego badania. Cienkie objęły prawdziwą średnią, grube z lampką — chybiły.',
      T1_DOMAIN,
      'średni czas klatki w badaniu (ms)',
    );
  },
  readouts(s): Readout[] {
    const n = s.intervals.length;
    const h = hitsOf(s.intervals);
    const row = rowSeA(G, s.m);
    const tr = trueSeA(G, s.m);
    return [
      { label: 'przedziały, które objęły prawdę', text: n > 0 ? `${fmtInt(h)} z ${fmtInt(n)}` : 'jeszcze brak', ...(n > 0 ? { value: h } : {}), tag: 'trafienie', strong: true },
      { label: 'odchylenie, które widzi bootstrap po wierszach (rachunek, ms)', text: fmtFixed(row, 3), value: row, tag: 'wiersze' },
      { label: 'prawdziwe odchylenie średniej (rachunek, ms)', text: fmtFixed(tr, 3), value: tr, tag: 'prawda' },
    ];
  },
};

// ───────────────────────────── 2. maksimum ─────────────────────────────

const maxCache = new Map<number, MaxCase>();

const maxDemo: Demo<MaxCase> = {
  params: [],
  intro: `${sesji(MAX_N)} z tygodnia i bootstrap maksimum (${zLosowan(B)}). Zmień ziarno: słup zawsze stoi przy największej sesji próby.`,
  init(env) {
    let c = maxCache.get(env.seed);
    if (!c) {
      if (maxCache.size > 12) maxCache.clear();
      c = maxCase(env.rng(STREAM_MAX));
      maxCache.set(env.seed, c);
    }
    return c;
  },
  view(c) {
    return maxScene({
      sample: c.sample,
      sampleMax: c.sampleMax,
      weekMax: c.weekMax,
      maxima: c.maxima,
      count: c.maxima.length,
      iv: { lo: c.lo, hi: c.hi },
      title: `próba: ${sesji(MAX_N)} z tygodnia (długości w min)`,
      histTitle: `maksima z ${zLosowan(c.maxima.length)}`,
      caption: 'Pomarańczowy histogram: maksimum każdego losowania. Przerywana kreska: najdłuższa sesja całego tygodnia — tam bootstrap nie sięga.',
    });
  },
  readouts(c): Readout[] {
    const share = c.withMax / c.maxima.length;
    return [
      { label: 'losowania z najdłuższą sesją próby', text: fmtPct(share), value: share, tag: 'maksima', strong: true },
      { label: 'szansa z rachunku', text: fmtPct(containChance(MAX_N)), value: containChance(MAX_N) },
      { label: 'górna granica przedziału (min)', text: fmtFixed(c.hi, 1), value: c.hi, tag: 'maksima' },
      { label: 'najdłuższa sesja tygodnia (min)', text: fmtFixed(c.weekMax, 1), value: c.weekMax, tag: 'prawda' },
    ];
  },
};

// ───────────────────────────── 3. długość bloku ─────────────────────────────

export interface BlockState {
  L: number;
  series: Float64Array;
  starts: Uint16Array;
  minute: Float64Array;
  block: Float64Array;
  blockIv: { lo: number; hi: number };
  minuteIv: { lo: number; hi: number };
}

const seriesCache = new Map<number, Float64Array>();
const blockCache = new Map<string, BlockState>();
const T3_DEFAULT = 5;

const blockDemo: Demo<BlockState> = {
  params: [{ id: 'block', label: 'Długość bloku', kind: 'slider', default: T3_DEFAULT, values: [...BLOCKS], format: (v) => `${fmtInt(v)} min` }],
  intro: `Szereg ${minut(MINUTES)} z lekcji, bootstrap blokowy z ${zLosowan(B)}. Przesuń suwak od ${fmtInt(BLOCKS[0])} do ${fmtInt(BLOCKS[BLOCKS.length - 1])} min i patrz na odchylenie obok prawdy.`,
  init(env) {
    const L = typeof env.params.block === 'number' && BLOCKS.includes(env.params.block) ? env.params.block : T3_DEFAULT;
    const key = `${env.seed}|${L}`;
    const hit = blockCache.get(key);
    if (hit) return hit;
    let series = seriesCache.get(env.seed);
    if (!series) {
      series = drawMinutes(env.rng(STREAM_SERIES));
      seriesCache.set(env.seed, series);
    }
    const minute = blockBoot(series, 1, env.rng(STREAM_MIN));
    const block = L === 1 ? minute : blockBoot(series, L, env.rng(STREAM_BLOCK));
    const st: BlockState = {
      L,
      series,
      starts: firstBlockStarts(env.rng(L === 1 ? STREAM_MIN : STREAM_BLOCK), L),
      minute: minute.distribution,
      block: block.distribution,
      minuteIv: { lo: minute.lower, hi: minute.upper },
      blockIv: { lo: block.lower, hi: block.upper },
    };
    if (blockCache.size > 30) blockCache.clear();
    blockCache.set(key, st);
    return st;
  },
  view(s) {
    const k = blocksPerDraw(s.L);
    const sp = seriesParts({
      series: s.series,
      L: s.L,
      starts: s.starts,
      title: 'średni czas klatki Areny, minuta po minucie',
      midTitle: `pierwsze losowanie: ${blokow(k)} po ${fmtInt(s.L)} min`,
    });
    const hp = histPair({
      domain: B_DOMAIN,
      bin: B_BIN,
      grey: { values: s.minute, count: s.minute.length, title: 'po minutach', iv: s.minuteIv, color: 'neutral', tag: 'minuty' },
      orange: { values: s.block, count: s.block.length, title: `bloki po ${fmtInt(s.L)} min`, iv: s.blockIv, color: 'orange', tag: 'bloki' },
      truth: { value: SERIES_LEVEL, text: `prawdziwy poziom ${ms(SERIES_LEVEL)}` },
      axisTitle: 'średnia z losowania (ms)',
      digits: 2,
    });
    return compose({
      tlo: sp.tlo,
      histTlo: hp.histTlo,
      szary: hp.szary,
      pom: hp.pom,
      osPion: sp.osPion,
      osGora: sp.osGora,
      osDol: hp.osDol,
      lines: [...(sp.lines ?? []), ...(hp.lines ?? [])],
      labels: [...(sp.labels ?? []), ...(hp.labels ?? [])],
      caption: 'Na górze szereg i bloki pierwszego losowania, w środku te bloki sklejone. Na dole: szary — bootstrap po minutach, pomarańczowy — blokowy.',
    });
  },
  readouts(s): Readout[] {
    const b = sdOf(s.block);
    const mn = sdOf(s.minute);
    return [
      { label: `odchylenie z bloków po ${fmtInt(s.L)} min (ms)`, text: fmtFixed(b, 3), value: b, tag: 'bloki', strong: true },
      { label: 'odchylenie z bootstrapu po minutach (ms)', text: fmtFixed(mn, 3), value: mn, tag: 'minuty' },
      { label: 'prawdziwe odchylenie średniej (rachunek, ms)', text: fmtFixed(CALC_B.trueSe, 3), value: CALC_B.trueSe, tag: 'prawda' },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const rowRatio = trueSeA(G, M) / rowSeA(G, M);

export const traps: Trap[] = [
  {
    id: '6.9-t1',
    title: 'Wiersze to nie obserwacje',
    claim: '„Mam milion wierszy, więc niepewność jest mikroskopijna.”',
    body: `Bootstrap po wierszach rzeczywiście daje bardzo wąski przedział — bo zakłada, że każdy wiersz pochodzi z innej, niezależnej sesji. Próbki z jednej sesji mówią prawie to samo, więc liczy się liczba sesji, nie wierszy. Przy ${fmtCountCase(G, 'sesji', 'sesjach')} po ${fmtInt(M)} próbek prawdziwe odchylenie średniej jest ok. ${krotnie(rowRatio, 1)} większe niż to, które widzi bootstrap po wierszach. Dokładanie próbek do tych samych sesji prawie nic nie zmienia: rośnie tylko liczba wierszy, a niepewność zostaje.`,
    watch: `Uruchom „${prob(TRIES)} z prawdy” po wierszach i policz grube kreski z lampką (chybione); potem przełącz na całe sesje i powtórz. Na koniec przesuń próbki na sesję z ${fmtInt(T1_M[0])} do ${fmtInt(T1_M[T1_M.length - 1])}: odchylenie widziane przez bootstrap po wierszach maleje, prawdziwe prawie stoi.`,
    demo: coverDemo,
    fix: { lessonId: '12.1', text: 'pseudoreplikacja: tysiące pomiarów z kilku jednostek' },
  },
  {
    id: '6.9-t2',
    title: 'Bootstrap nie sięga ponad dane',
    claim: '„Policzę bootstrapem przedział dla najdłuższej sesji tygodnia.”',
    body: `Losowanie z próby nie może dać wartości większej niż największy pomiar w próbie. Przy ${fmtCountCase(MAX_N, 'sesji', 'sesjach')} każde losowanie zawiera najdłuższą sesję próby z szansą ok. ${fmtPct(containChance(MAX_N))}, więc histogram maksimów to jeden wysoki słup, a górna granica przedziału stoi dokładnie na największym pomiarze. Najdłuższa sesja całego tygodnia leży zwykle dużo dalej — bootstrap jej nie widzi i nie ma jak jej zobaczyć.`,
    watch: 'Porównaj górną granicę przedziału z przerywaną kreską najdłuższej sesji tygodnia. Zmień ziarno: odstęp się zmienia, słup przy maksimum próby zostaje.',
    demo: maxDemo,
    fix: { lessonId: '6.7', text: 'przedział dla wysokiego percentyla z pozycji i ile danych na niego trzeba' },
  },
  {
    id: '6.9-t3',
    title: 'Za krótki blok rozcina zależność',
    claim: `„Blok to blok — wezmę po ${fmtInt(T3_DEFAULT)} minut, będzie więcej różnych sklejeń.”`,
    body: `Krótkie bloki rzeczywiście dają więcej różnych sklejeń, ale rozcinają to, co miały zachować. Gdy sąsiednie minuty są do siebie podobne przez kilkanaście minut, blok ${fmtInt(T3_DEFAULT)}-minutowy co chwilę skleja minuty, które w szeregu leżały daleko od siebie, i znów udaje niezależne dane. Odchylenie wychodzi za małe: przy blokach po ${fmtInt(T3_DEFAULT)} min średnio ok. ${fmtFixed(ANCHOR.block5Sd, 3)} ms wobec prawdziwych ${fmtFixed(CALC_B.trueSe, 3)} ms.`,
    watch: `Przesuń suwak długości bloku od ${fmtInt(BLOCKS[0])} do ${fmtInt(BLOCKS[BLOCKS.length - 1])} min i patrz na odczyt odchylenia obok prawdy. Przy blokach po kilkadziesiąt minut zbliża się do niej, przy krótkich zostaje daleko.`,
    demo: blockDemo,
    fix: { lessonId: '10.2', text: 'podobieństwo sąsiednich pomiarów i efektywna liczba obserwacji' },
  },
];

/** Do testów. */
export const _demos = { coverDemo, maxDemo, blockDemo };
