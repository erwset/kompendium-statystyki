/**
 * Lekcja 4.4 — pułapki („kiedy to kłamie”), sceny płaskie (obszar pułapki ok. 667 × 450 px):
 *   1. „pełny okres = dobry generator” — pary kolejnych stanów: licznik (1 × stan + 1) i przepis lekcji układają się w linie,
 *   2. „ziarno nic nie zmienia”        — pierścienie przepisu kolegi, suwak ziarna i okres z tego ziarna,
 *   3. „wystarczy ogromny zakres”      — karta warunków dla zakresu milion: okres 500 000 przy mnożniku 11.
 */
import { fmtInt, fmtList } from '../../engine/format';
import type { BlockItem, Color, Demo, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { A, BIG, C, COUNTER, FRIEND, M, SEED0, bigPeriod, conditions, loops, orbit, pairLines, periodFrom, step } from './model';
import { CAM_TRAP, card, pairPlot, recipe, ringLabels, ringLayout, ringLines } from './scene';

const TRAP_TOP = (CAM_TRAP.viewHeight ?? 16) / 2;

// ───────────────────────────── 1. pełny okres to nie losowość ─────────────────────────────

export interface PairsState {
  a: number;
  c: number;
  period: number;
  lines: number;
  h: number[];
}

const pairsDemo: Demo<PairsState> = {
  params: [
    {
      id: 'przepis',
      label: 'Przepis',
      kind: 'choice',
      default: 'licznik',
      options: [
        { value: 'licznik', label: `${fmtInt(COUNTER.a)} × stan + ${fmtInt(COUNTER.c)}` },
        { value: 'lekcja', label: `${fmtInt(A)} × stan + ${fmtInt(C)}` },
      ],
    },
  ],
  intro: `Dwa przepisy na zegarze ${fmtInt(M)}, oba z pełnym okresem. Każdy punkt to para: stan i następny stan.`,
  init(env) {
    const [a, c] = env.params.przepis === 'lekcja' ? [A, C] : [COUNTER.a, COUNTER.c];
    const pl = pairLines(a, c);
    return { a, c, period: periodFrom(SEED0, a, c), lines: pl.lines, h: pl.h };
  },
  view(s) {
    const color: Color = s.a === COUNTER.a ? 'blue' : 'orange';
    const p = pairPlot({ x0: -10.4, y0: -6.7, side: 12, m: M }, (x) => step(x, s.a, s.c), color);
    // linie rodziny h: punkty o tej samej wartości h1 × stan + h2 × następny leżą na jednej prostej
    const groups = new Map<number, number[]>();
    for (let x = 0; x < M; x++) {
      const v = s.h[0] * x + s.h[1] * step(x, s.a, s.c);
      groups.set(v, [...(groups.get(v) ?? []), x]);
    }
    const u = 12 / M;
    const fam: LineSeries[] = [...groups.values()]
      .filter((xs) => xs.length > 1)
      .map((xs, i) => {
        const at = (x: number): [number, number, number] => [-10.4 + (x + 0.5) * u, -6.7 + (step(x, s.a, s.c) + 0.5) * u, -0.05];
        return { key: `rodzina-${i}`, points: [at(xs[0]), at(xs[xs.length - 1])], color, width: 1.2, opacity: 0.45, dashed: true, tags: ['linie'] };
      });
    const first = orbit(SEED0, s.a, s.c).slice(0, 6);
    const labels: LabelItem[] = [
      ...p.labels,
      { key: 'tytul', pos: [-11.6, TRAP_TOP - 0.7, 0], text: `pary kolejnych stanów: ${recipe(s.a, s.c)}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'r-okres', pos: [3.0, 4.6, 0], text: `okres z ziarna ${fmtInt(SEED0)}: ${fmtInt(s.period)}`, style: 'value', color: 'blue', anchor: 'left' },
      { key: 'r-ciag', pos: [3.0, 3.5, 0], text: `stany: ${first.map(fmtInt).join(', ')}, …`, style: 'normal', anchor: 'left' },
      { key: 'r-linie', pos: [3.0, 2.4, 0], text: `punkty leżą na ${s.lines === 1 ? '1 linii' : `${fmtInt(s.lines)} liniach`}`, style: 'value', color, anchor: 'left', tags: ['linie'] },
    ];
    return {
      camera: CAM_TRAP,
      actors: [
        { kind: 'lines', id: 'linie', series: [...p.lines, ...fam] },
        { kind: 'blocks', id: 'pary', shape: 'sphere', items: p.blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Przerywane linie łączą punkty z tej samej prostej. Oba przepisy mają pełny okres, a punkty nie wypełniają kwadratu.`,
    };
  },
  readouts(s): Readout[] {
    return [
      { label: `okres z ziarna ${fmtInt(SEED0)}`, text: fmtInt(s.period), value: s.period },
      { label: 'proste, na których leżą wszystkie pary', text: fmtInt(s.lines), value: s.lines, strong: true, tag: 'linie' },
    ];
  },
};

// ───────────────────────────── 2. okres zależy od ziarna ─────────────────────────────

export interface SeedState {
  seed: number;
  period: number;
}

const seedDemo: Demo<SeedState> = {
  params: [{ id: 'ziarno', label: 'Ziarno', kind: 'slider', default: SEED0, min: 0, max: M - 1, step: 1, format: (v) => fmtInt(v) }],
  intro: `Przepis kolegi ${recipe(FRIEND.a, FRIEND.c)}. Przesuwaj ziarno i patrz, na który pierścień trafia.`,
  init(env) {
    const v = env.params.ziarno;
    const seed = typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < M ? v : SEED0;
    return { seed, period: periodFrom(seed, FRIEND.a, FRIEND.c) };
  },
  view(s) {
    const L = loops(FRIEND.a, FRIEND.c);
    const lay = ringLayout(L.cycles, -11.6, 11.6, TRAP_TOP - 1.8);
    const mine = L.ringOf[s.seed];
    const ringColor = (i: number): Color => (i === mine ? 'blue' : 'muted');
    const blocks: BlockItem[] = Array.from({ length: M }, (_, x) => ({
      key: `s-${x}`,
      pos: lay.pos.get(x)!,
      size: [0.5, 0.5, 0.2],
      color: x === s.seed ? 'accent' : ringColor(L.ringOf[x]),
      tags: ['petle'],
      info: `stan ${fmtInt(x)}: pętla ${fmtInt(L.cycles[L.ringOf[x]].length)}`,
    }));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [-11.6, TRAP_TOP - 0.7, 0], text: `pętle przepisu ${recipe(FRIEND.a, FRIEND.c)}`, style: 'title', anchor: 'left', keepLit: true },
      ...ringLabels(lay.rings, (i) => (i === mine ? 'blue' : 'ink')),
      { key: 'odczyt', pos: [-11.6, lay.bottom - 0.6, 0], text: `ziarno ${fmtInt(s.seed)}: okres ${fmtInt(s.period)}`, style: 'value', color: s.period === M ? 'blue' : 'orange', anchor: 'left' },
    ];
    return {
      camera: CAM_TRAP,
      actors: [
        { kind: 'lines', id: 'linie', series: ringLines(L.cycles, lay.pos, ringColor) },
        { kind: 'blocks', id: 'stany', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Niebieski pierścień: pętla, na której leży wybrane ziarno (klocek w kolorze wyróżnienia). Liczba pod pierścieniem: jego długość.',
    };
  },
  readouts(s): Readout[] {
    const lens = loopLengthsDistinct();
    return [
      { label: `okres z ziarna ${fmtInt(s.seed)}`, text: fmtInt(s.period), value: s.period, strong: true },
      { label: 'możliwe okresy tego przepisu', text: fmtList(lens.map(fmtInt)) },
    ];
  },
};

const loopLengthsDistinct = (): number[] => [...new Set(loops(FRIEND.a, FRIEND.c).cycles.map((x) => x.length))];

// ───────────────────────────── 3. ogromny zakres ─────────────────────────────

export interface BigState {
  a: number;
  period: number;
}

const BAR = { x0: 1.6, x1: 11.4, y: -1.2, h: 0.9 };

const bigDemo: Demo<BigState> = {
  params: [
    {
      id: 'mnoznik',
      label: 'Mnożnik',
      kind: 'choice',
      default: String(BIG.a),
      options: [
        { value: String(BIG.a), label: fmtInt(BIG.a) },
        { value: String(BIG.fixA), label: fmtInt(BIG.fixA) },
      ],
    },
  ],
  intro: `Zakres ${fmtInt(BIG.m)}, przyrost ${fmtInt(BIG.c)}. Okres liczymy raz, przejściem po pętli.`,
  init(env) {
    const a = env.params.mnoznik === String(BIG.fixA) ? BIG.fixA : BIG.a;
    return { a, period: bigPeriod(a) };
  },
  view(s) {
    const k = conditions(s.a, BIG.c, BIG.m);
    const share = s.period / BIG.m;
    const full = s.period === BIG.m;
    const w = BAR.x1 - BAR.x0;
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [-11.6, TRAP_TOP - 0.7, 0], text: `zakres ${fmtInt(BIG.m)}: ${recipe(s.a, BIG.c, BIG.m)}`, style: 'title', anchor: 'left', keepLit: true },
      ...card(k, { id: 'k', x0: -11.6, yTop: 5.6, header: `karta: ${fmtInt(s.a)} × stan + ${fmtInt(BIG.c)}` }),
      { key: 'p-t', pos: [BAR.x0, BAR.y + 1.4, 0], text: `okres z ziarna ${fmtInt(SEED0)}: ${fmtInt(s.period)}`, style: 'value', color: full ? 'blue' : 'orange', anchor: 'left', tags: ['okres'] },
      { key: 'p-0', pos: [BAR.x0, BAR.y - 0.95, 0], text: '0', style: 'muted' },
      { key: 'p-m', pos: [BAR.x1, BAR.y - 0.95, 0], text: fmtInt(BIG.m), style: 'muted', anchor: 'right' },
    ];
    return {
      camera: CAM_TRAP,
      actors: [
        { kind: 'plane', id: 'pasek-tlo', center: [(BAR.x0 + BAR.x1) / 2, BAR.y, -0.1], size: [w, BAR.h], normal: 'z', color: 'muted', opacity: 0.35, outline: true },
        { kind: 'plane', id: 'pasek', center: [BAR.x0 + (w * share) / 2, BAR.y, 0], size: [w * share, BAR.h], normal: 'z', color: full ? 'blue' : 'orange', opacity: 0.8, tags: ['okres'] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Pasek: jaką część ${fmtInt(BIG.m)} stanów generator obchodzi z ziarna ${fmtInt(SEED0)}.`,
    };
  },
  readouts(s): Readout[] {
    return [
      { label: `okres z ziarna ${fmtInt(SEED0)}`, text: fmtInt(s.period), value: s.period, strong: true, tag: 'okres' },
      { label: 'część zakresu', text: `${fmtInt(s.period)} / ${fmtInt(BIG.m)}`, tag: 'okres' },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const COUNTER_LINES = pairLines(COUNTER.a, COUNTER.c).lines;
const LESSON_LINES = pairLines(A, C).lines;
const FRIEND_LENS = loopLengthsDistinct();
const BIG_K = conditions(BIG.a, BIG.c, BIG.m);

export const traps: Trap[] = [
  {
    id: 'pelny-okres',
    title: 'Pełny okres to nie losowość',
    claim: `„Wszystkie ${fmtInt(M)} stany padają po kolei, więc boty są rozłożone losowo.”`,
    body: `Pełny okres mówi tylko, że żaden stan nie powtórzy się przed końcem obiegu. Nic nie mówi o tym, w jakiej kolejności stany przychodzą. ${recipe(COUNTER.a, COUNTER.c)} ma pełny okres i daje 0, 1, 2, 3… — zero losowości: każdy bot stoi tuż obok poprzedniego. Przepis lekcji miesza lepiej, ale pary kolejnych stanów też układają się w kilka równoległych linii. Generator trzeba więc jeszcze zbadać testami.`,
    watch: `Przełącz przepis i porównaj kwadraty. Przy mnożniku ${fmtInt(COUNTER.a)} punkty leżą na ${COUNTER_LINES === 1 ? '1 linii' : `${fmtInt(COUNTER_LINES)} liniach`}${COUNTER_LINES === 2 ? ` (na drugiej tylko jeden punkt: przekręcenie zegara z ${fmtInt(M - 1)} na 0)` : ''}, przy ${fmtInt(A)} — na ${fmtInt(LESSON_LINES)} równoległych. Sprawdź odczyt okresu: w obu wersjach wynosi ${fmtInt(M)}.`,
    demo: pairsDemo,
    fix: { lessonId: '4.5', text: 'te linie w trzech wymiarach, czyli płaszczyzny (testy, które je łapią: lekcja 4.19)' },
  },
  {
    id: 'ziarno',
    title: 'Okres zależy od ziarna',
    claim: `„Sprawdziłem z ziarnem ${fmtInt(SEED0)}: okres ${fmtInt(periodFrom(SEED0, FRIEND.a, FRIEND.c))}. Każde ziarno da ${fmtInt(periodFrom(SEED0, FRIEND.a, FRIEND.c))}.”`,
    body: `Przy pełnym okresie tak jest: jedna pętla przez całą tarczę i każde ziarno na niej leży. Gdy warunki nie są spełnione, tarcza rozpada się na kilka pętli, często różnej długości. W przepisie kolegi ${recipe(FRIEND.a, FRIEND.c)} pętle mają długość ${fmtList(FRIEND_LENS.map(fmtInt), 'albo')}, a ziarno ${fmtInt(FRIEND.stuck)} stoi w miejscu. Okres z jednego ziarna nie mówi więc nic pewnego o innych.`,
    watch: `Przesuń ziarno od 0 do ${fmtInt(M - 1)} i patrz na odczyt „okres z ziarna”. Znajdź ziarno ${fmtInt(FRIEND.stuck)}.`,
    demo: seedDemo,
    fix: { lessonId: '4.2', text: 'graf przejść — dokąd prowadzi każde ziarno' },
  },
  {
    id: 'zakres',
    title: 'Ogromny zakres nie wystarcza',
    claim: `„Zakres ${fmtInt(BIG.m)}, więc ${fmtInt(BIG.m)} różnych stanowisk.”`,
    body: `Zakres to tylko górna granica okresu. ${recipe(BIG.a, BIG.c, BIG.m)} spełnia dwa warunki: przyrost ${fmtInt(BIG.c)} nie ma wspólnego dzielnika z milionem, a ${fmtInt(BIG.a)} − 1 = ${fmtInt(BIG_K.am1)} dzieli się przez 2 i przez 5. Zawodzi trzeci: milion dzieli się przez 4, a ${fmtInt(BIG_K.am1)} nie. Okres wynosi ${fmtInt(bigPeriod(BIG.a))}, czyli połowę zakresu. Duży zakres niczego nie zastąpi — warunki trzeba sprawdzić.`,
    watch: `Patrz na pomarańczowy wiersz „czwórka” i na pasek. Potem przełącz mnożnik na ${fmtInt(BIG.fixA)}: wszystkie trzy wiersze dostają ✓, a pasek wypełnia się cały.`,
    demo: bigDemo,
    fix: { lessonId: '4.5', text: 'nawet przy pełnym okresie zostaje struktura kratowa' },
  },
];
