/**
 * Lekcja 0.4 — pułapki: liczby zamiast odsetków przy grupach różnej wielkości, wartości spoza zakresu,
 * garby wyrzeźbione przez przypadek w małej próbie.
 */
import { fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { BlockItem, Demo, Env, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import {
  BUILDS,
  FIXED_RANGE,
  MID_MS,
  ORIGIN,
  SMALL,
  STREAM_TRAP_BUILDS,
  STREAM_TRAP_RANGE,
  STREAM_TRAP_SMALL,
  STUTTER,
  WEAK_MS,
  WIDTH,
  binOf,
  drawOneHump,
  drawSessions,
  extent,
  humps,
  leftEdge,
  makeBins,
  round2,
  tallest,
  withStutter,
  type Bins,
} from './model';
import { CAM_TRAP, TRAP, binRange, domainFor, histScene, humpText, losowan, ms, pct1, pctTick, readLabel, sesjach, sesji, xAxis, xScale, yAxis } from './scene';

const LABEL_Y = 3.6;
const LEGEND_Y = 5.0;

/** k-ty niezależny zestaw danych ze strumienia (k od 0). */
function nthFork(env: Env, stream: number, k: number): Rng {
  const r = env.rng(stream);
  let f = r.fork();
  for (let d = 0; d < k; d++) f = r.fork();
  return f;
}

// ───────────────────────────── 1. liczby kontra odsetki ─────────────────────────────

interface BuildsState {
  old: Float64Array;
  fresh: Float64Array;
  share: boolean;
}

const fixedBins = (v: ArrayLike<number>): Bins => makeBins(v, FIXED_RANGE[0], WIDTH, FIXED_RANGE[1]);
/** Koszyk, w którym leży czas klatki słabego sprzętu (okolice 25 ms). */
const slowBin = (b: Bins): number => binOf(b, WEAK_MS);

function buildsView(s: BuildsState): SceneSpec {
  const bo = fixedBins(s.old);
  const bf = fixedBins(s.fresh);
  const scaleO = s.share ? 1 / s.old.length : 1;
  const scaleF = s.share ? 1 / s.fresh.length : 1;
  const top = Math.max(tallest(bo.counts) * scaleO, tallest(bf.counts) * scaleF, 1e-9);
  const f = TRAP;
  const domain: [number, number] = [FIXED_RANGE[0], FIXED_RANGE[1]];
  const x = xScale(f, domain);
  const u = f.h / top;
  const w = (x(bo.origin + bo.width) - x(bo.origin)) * 0.9;
  const shown = (c: number, n: number): string => (s.share ? pct1(c / n) : sesji(c));
  const bars: BlockItem[] = bo.counts.map((c, k) => ({
    key: `o${k}`,
    pos: [x(leftEdge(bo, k) + bo.width / 2), f.y0 + (c * scaleO * u) / 2, 0],
    size: [w, Math.max(0.001, c * scaleO * u), 0.2],
    color: 'blue',
    opacity: 0.6,
    tags: ['build-old'],
    info: `build ${BUILDS.old.name}, koszyk ${binRange(bo, k)}: ${shown(c, s.old.length)}`,
  }));
  const pts: Vec3[] = [[x(bf.origin), f.y0, 0.3]];
  bf.counts.forEach((c, k) => {
    const y = f.y0 + c * scaleF * u;
    pts.push([x(leftEdge(bf, k)), y, 0.3], [x(leftEdge(bf, k + 1)), y, 0.3]);
  });
  pts.push([x(bf.end), f.y0, 0.3]);
  const k = slowBin(bo);
  const labels: LabelItem[] = [
    readLabel('legenda-old', f.x0, LEGEND_Y, `build ${BUILDS.old.name}: ${sesji(s.old.length)} (słupki)`, 'left', 'blue', ['build-old']),
    readLabel('legenda-fresh', f.x1, LEGEND_Y, `build ${BUILDS.fresh.name}: ${sesji(s.fresh.length)} (obrys)`, 'right', 'orange', ['build-fresh']),
    readLabel('koszyk-old', f.x0, LABEL_Y, `${binRange(bo, k)}: ${shown(bo.counts[k], s.old.length)}`, 'left', 'blue', ['build-old']),
    readLabel('koszyk-fresh', f.x1, LABEL_Y, `${binRange(bf, k)}: ${shown(bf.counts[k], s.fresh.length)}`, 'right', 'orange', ['build-fresh']),
  ];
  return {
    camera: CAM_TRAP,
    actors: [
      xAxis(f, domain),
      yAxis(f, top, s.share ? 'odsetek sesji' : 'liczba sesji', s.share ? pctTick : undefined),
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'obrys', series: [{ key: 'fresh', points: pts, color: 'orange', width: 3, tags: ['build-fresh'] } satisfies LineSeries] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: s.share
      ? 'Oś w odsetkach: każdy build dzielony przez własną liczbę sesji. Słupki i obrys prawie się pokrywają.'
      : `Oś w liczbach sesji: build ${BUILDS.old.name} ma ${krotnie(s.old.length / s.fresh.length)} więcej sesji, więc i wyższe słupki.`,
  };
}

function shareFormula(name: string, c: number, n: number, b: Bins, k: number, tag: string): LiveFormula {
  return {
    result: { label: `odsetek w koszyku ${binRange(b, k)} (build ${name})`, value: c / n, text: pct1(c / n), tag },
    expr: [{ label: 'sesje w koszyku', value: c, text: fmtInt(c), tag }, '/', { label: 'wszystkie sesje grupy', value: n, text: fmtInt(n), tag }],
  };
}

const buildsDemo: Demo<BuildsState> = {
  intro: 'Dwa buildy, ten sam świat (ten sam kształt czasów klatki), różna liczba sesji. Przełącz oś pionową.',
  params: [{ id: 'odsetek', label: 'Oś pionowa: odsetek sesji', kind: 'toggle', default: false }],
  init(env) {
    const r = env.rng(STREAM_TRAP_BUILDS);
    return { old: drawSessions(r.fork(), BUILDS.old.n), fresh: drawSessions(r.fork(), BUILDS.fresh.n), share: env.params.odsetek === true };
  },
  view: buildsView,
  readouts(s) {
    const bo = fixedBins(s.old);
    const bf = fixedBins(s.fresh);
    const k = slowBin(bo);
    return [
      { label: `build ${BUILDS.old.name}: sesje w koszyku ${binRange(bo, k)}`, text: fmtInt(bo.counts[k]), value: bo.counts[k], tag: 'build-old' },
      { label: `build ${BUILDS.fresh.name}: sesje w koszyku ${binRange(bf, k)}`, text: fmtInt(bf.counts[k]), value: bf.counts[k], tag: 'build-fresh' },
      { label: `build ${BUILDS.old.name}: odsetek w tym koszyku`, text: pct1(bo.counts[k] / s.old.length), value: bo.counts[k] / s.old.length, strong: true },
      { label: `build ${BUILDS.fresh.name}: odsetek w tym koszyku`, text: pct1(bf.counts[k] / s.fresh.length), value: bf.counts[k] / s.fresh.length, strong: true },
    ];
  },
  formulas(s) {
    const bo = fixedBins(s.old);
    const bf = fixedBins(s.fresh);
    const k = slowBin(bo);
    return [shareFormula(BUILDS.old.name, bo.counts[k], s.old.length, bo, k, 'build-old'), shareFormula(BUILDS.fresh.name, bf.counts[k], s.fresh.length, bf, k, 'build-fresh')];
  },
};

// ───────────────────────────── 2. wartości spoza zakresu ─────────────────────────────

interface RangeState {
  values: Float64Array;
  stutter: Uint8Array;
  fixed: boolean;
}

function rangeBins(s: RangeState): Bins {
  if (s.fixed) return makeBins(s.values, FIXED_RANGE[0], WIDTH, FIXED_RANGE[1]);
  const lo = Math.floor(extent(s.values)[0] / WIDTH) * WIDTH;
  return makeBins(s.values, lo, WIDTH);
}

function rangeView(s: RangeState): SceneSpec {
  const b = rangeBins(s);
  const domain: [number, number] = s.fixed ? [FIXED_RANGE[0], FIXED_RANGE[1]] : domainFor(b.origin, b.end);
  const out = b.below + b.above;
  const hi = extent(s.values)[1];
  return histScene({
    camera: CAM_TRAP,
    frame: TRAP,
    values: s.values,
    domain,
    bins: b,
    layout: 'columns',
    look: { highlight: -1, marked: s.stutter, markedTag: 'zaciecie' },
    yAxis: { title: 'liczba sesji' },
    labels: [
      readLabel('lewy', TRAP.x0, LABEL_Y, `na wykresie: ${sesji(s.values.length - out)}`, 'left'),
      readLabel('prawy', TRAP.x1, LABEL_Y, `poza zakresem: ${sesji(out)}`, 'right', 'orange', ['zaciecie']),
      readLabel('max', TRAP.x1, LEGEND_Y, `najdłuższy czas: ${ms(round2(hi))}`, 'right'),
    ],
    caption: s.fixed
      ? `Stały zakres ${fmtNum(FIXED_RANGE[0])}–${ms(FIXED_RANGE[1])}: sesje dłuższe po prostu znikają z wykresu.`
      : s.stutter.some((x) => x === 1)
        ? 'Zakres od najmniejszej do największej wartości: sesje z zacięciem (pomarańczowe) stoją daleko po prawej.'
        : 'Zakres od najmniejszej do największej wartości. Bez zacięć wszystkie sesje mieszczą się w zwykłym zakresie.',
  });
}

const rangeDemo: Demo<RangeState> = {
  intro: `${fmtNum(STUTTER.share * 100)}% sesji ma zacięcia: ich czas klatki jest ${krotnie(STUTTER.factor)} dłuższy. Przełączaj zakres osi i same zacięcia.`,
  params: [
    { id: 'zaciecia', label: 'Sesje z zacięciem', kind: 'toggle', default: true },
    { id: 'staly', label: `Stały zakres ${fmtNum(FIXED_RANGE[0])}–${ms(FIXED_RANGE[1])}`, help: 'Wyłączony: od najmniejszej do największej wartości.', kind: 'toggle', default: true },
  ],
  init(env) {
    const r = env.rng(STREAM_TRAP_RANGE);
    const base = drawSessions(r.fork());
    const st = withStutter(base, r.fork());
    const on = env.params.zaciecia !== false;
    return { values: on ? st.values : base, stutter: on ? st.stutter : new Uint8Array(base.length), fixed: env.params.staly !== false };
  },
  view: rangeView,
  readouts(s) {
    const b = rangeBins(s);
    const out = b.below + b.above;
    return [
      { label: 'sesje na wykresie', text: fmtInt(s.values.length - out), value: s.values.length - out },
      { label: 'poza zakresem', text: sesji(out), value: out, tag: 'zaciecie', strong: true },
      { label: 'najdłuższy czas klatki', text: ms(round2(extent(s.values)[1])), value: round2(extent(s.values)[1]) },
    ];
  },
  formulas(s) {
    const b = rangeBins(s);
    const out = b.below + b.above;
    return [
      {
        result: { label: 'sesje na wykresie', value: s.values.length - out, text: fmtInt(s.values.length - out) },
        expr: [{ label: 'wszystkie sesje', value: s.values.length, text: fmtInt(s.values.length) }, '−', { label: 'sesje poza zakresem', value: out, text: fmtInt(out), tag: 'zaciecie' }],
      },
    ];
  },
};

// ───────────────────────────── 3. garby z przypadku ─────────────────────────────

interface SmallState {
  n: number;
  /** Numer bieżącego losowania (od 0). */
  draw: number;
  values: Float64Array;
  /** Liczba garbów w kolejnych losowaniach akcji. */
  results: number[];
}

const smallBins = (s: SmallState): Bins => makeBins(s.values, ORIGIN, WIDTH);
const twoPlus = (r: readonly number[]): number => r.filter((k) => k >= 2).length;

function smallView(s: SmallState): SceneSpec {
  const b = smallBins(s);
  const peaks = humps(b.counts);
  const labels: LabelItem[] = [readLabel('lewy', TRAP.x0, LABEL_Y, humpText(peaks.length), 'left', 'accent', ['garby'])];
  if (s.results.length > 0) {
    labels.push(readLabel('prawy', TRAP.x1, LABEL_Y, `dwa garby lub więcej: ${fmtInt(twoPlus(s.results))} z ${losowan(s.results.length)}`, 'right', 'accent'));
  }
  return histScene({
    camera: CAM_TRAP,
    frame: TRAP,
    values: s.values,
    domain: domainFor(ORIGIN, b.end),
    bins: b,
    layout: 'columns',
    look: { highlight: -1 },
    yAxis: { title: 'liczba sesji' },
    peaks,
    labels,
    caption: `Świat z jednym garbem (sprzęt średni, średnio ${ms(MID_MS)}). Losowanie ${fmtInt(s.draw + 1)}: ${sesji(s.n)}, koszyki po ${ms(WIDTH)}.`,
  });
}

const smallDemo: Demo<SmallState> = {
  intro: `Wszystkie sesje pochodzą z jednego dzwonu: średnio ${ms(MID_MS)}, rozrzut ${ms(SMALL.sd)}. Prawdziwy garb jest jeden.`,
  params: [
    {
      id: 'sesje',
      label: 'Liczba sesji',
      kind: 'choice',
      default: String(SMALL.n),
      options: [
        { value: String(SMALL.n), label: sesji(SMALL.n) },
        { value: String(SMALL.big), label: sesji(SMALL.big) },
      ],
    },
  ],
  init(env) {
    const n = Number(env.params.sesje ?? SMALL.n) || SMALL.n;
    return { n, draw: 0, values: drawOneHump(nthFork(env, STREAM_TRAP_SMALL, 0), n), results: [] };
  },
  view: smallView,
  readouts(s) {
    const peaks = humps(smallBins(s).counts).length;
    const out: Readout[] = [{ label: 'garbów według reguły (to losowanie)', text: fmtInt(peaks), value: peaks, tag: 'garby' }];
    if (s.results.length > 0) {
      out.push({ label: `losowania z co najmniej dwoma garbami (z ${fmtInt(s.results.length)})`, text: fmtInt(twoPlus(s.results)), value: twoPlus(s.results), strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'losuj',
      label: `Losuj ${fmtInt(SMALL.draws)} razy`,
      *run(s, env) {
        let cur = s;
        const results: number[] = [];
        for (let d = 1; d <= SMALL.draws; d++) {
          const values = drawOneHump(nthFork(env, STREAM_TRAP_SMALL, s.draw + d), s.n);
          results.push(humps(makeBins(values, ORIGIN, WIDTH).counts).length);
          cur = { ...cur, draw: s.draw + d, values, results: [...results] };
          if (d < SMALL.draws) yield cur;
        }
        return cur;
      },
      progress: (s) => s.results.length / SMALL.draws,
    },
  ],
};

// ───────────────────────────── pułapki ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'liczby-zamiast-odsetkow',
    title: 'Wyższe słupki = więcej problemów',
    claim: `„Build ${BUILDS.old.name} ma wyższe słupki w okolicy ${ms(WEAK_MS)} niż build ${BUILDS.fresh.name}, więc build ${BUILDS.fresh.name} naprawił wolne sesje.”`,
    body: `Wysokość słupka w liczbach rośnie razem z liczbą sesji. Build ${BUILDS.old.name} ma ${sesji(BUILDS.old.n)}, a build ${BUILDS.fresh.name} tylko ${fmtInt(BUILDS.fresh.n)} — ${krotnie(BUILDS.old.n / BUILDS.fresh.n)} mniej. Przy tym samym kształcie każdy słupek starszego buildu będzie więc mniej więcej tyle razy wyższy. Grupy różnej wielkości porównuj w odsetkach: odsetek w koszyku = sesje w koszyku / wszystkie sesje grupy. Oba histogramy rysuj na tych samych koszykach.`,
    watch: 'Przełącz oś pionową na odsetek sesji. Porównaj odczyty dla koszyka wolnych sesji: w liczbach dzieli je przepaść, w odsetkach różnica znika do kilku punktów procentowych.',
    demo: buildsDemo,
    fix: { lessonId: '1.8', text: 'Dwa rozkłady różnej wielkości porównuje się pewniej schodkami „jaki odsetek jest poniżej x” (dystrybuanta).' },
  },
  {
    id: 'poza-zakresem',
    title: 'Czego nie ma na wykresie, tego nie ma w danych',
    claim: `„Histogram ${fmtNum(FIXED_RANGE[0])}–${ms(FIXED_RANGE[1])} nie pokazuje nic powyżej ${ms(FIXED_RANGE[1])}, więc zacięć nie ma.”`,
    body: `Histogram ze stałym zakresem pomija wartości spoza niego bez ostrzeżenia: tak robi \`np.histogram\` z parametrem \`range\` i wiele narzędzi BI. Inne narzędzia doklejają takie wartości do ostatniego słupka, co też fałszuje obraz. Zanim zaufasz wykresowi, policz sesje poza zakresem i sprawdź największą wartość w danych.`,
    watch: 'Przy stałym zakresie spójrz na odczyt „poza zakresem”. Potem wyłącz stały zakres: sesje z zacięciem pojawią się daleko po prawej.',
    demo: rangeDemo,
    fix: { lessonId: '1.6', text: 'Wartości odstające: jak je znaleźć regułą zamiast na oko i co z nimi zrobić.' },
  },
  {
    id: 'garby-z-przypadku',
    title: 'Widzę dwa garby, więc są dwie grupy',
    claim: `„Na histogramie ${sesji(SMALL.n)} z porannej godziny w Arenie są dwa garby — to dwa rodzaje sprzętu.”`,
    body: `Przy małej liczbie sesji przypadek sam rzeźbi garby: w koszyku jest po kilka sesji, więc jedna sesja więcej tu, a mniej tam tworzy dołek. Pokaz losuje ${sesji(SMALL.n)} ze świata, w którym garb jest tylko jeden. Garb staje się wiarygodny dopiero wtedy, gdy przeżywa nowe dane — a przy ${sesjach(SMALL.n)} nowe dane łatwo go zabierają albo dodają nowy.`,
    watch: `Kliknij „Losuj ${fmtInt(SMALL.draws)} razy” przy ${sesjach(SMALL.n)} i policz losowania z dwoma garbami. Potem przełącz na ${sesji(SMALL.big)} i losuj jeszcze raz.`,
    demo: smallDemo,
    fix: { lessonId: '1.7', text: 'Kształt rozkładu: kiedy dwa garby to naprawdę mieszanka dwóch grup i jak ją rozbić.' },
  },
];
