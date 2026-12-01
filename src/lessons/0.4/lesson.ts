/**
 * LEKCJA 0.4 „Histogram" — jeden garb czy dwa? (rozdz. 0 planu, docs/specs/0.4.md).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu, koszyki, reguła garbu (wybitność jak scipy.signal.find_peaks),
 *   scene.ts   — budowa obrazu: chmura, kolumny klocków, krawędzie, strzałki garbów, drugi dzień,
 *   lesson.ts  — stan, osiem kroków, obraz i animacja spadania (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowe dane: czasy klatki 300 sesji, drugiego dnia i wysokości w chmurze, oraz szerokość
 * i początek koszyków bieżącej fazy. Zliczenia, garby i wszystkie liczby w tekstach liczone są z nich.
 */
import { lerp, lerp3, mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  CHECK_WIDTHS,
  N_SESSIONS,
  ORIGIN,
  ORIGINS,
  ORIGIN_SLIDER,
  PROM_MIN,
  PROM_PCT,
  STREAM_MAIN,
  STRONG_MS,
  WEAK_MS,
  WIDTH,
  WIDTHS,
  WIDTH_NARROW,
  WIDTH_ORIGIN_STEP,
  WIDTH_SLIDER,
  WIDTH_WIDE,
  binOf,
  checkWidths,
  drawDay,
  extent,
  humpCount,
  humps,
  leftEdge,
  makeBins,
  pickHighlight,
  round2,
  runsOf,
  tallest,
  widthsTwoEverywhere,
  type Bins,
  type Peak,
} from './model';
import {
  CAM_MAIN,
  MAIN,
  READ_Y,
  binCountFormula,
  binNumberFormulas,
  binRange,
  cloudBlocks,
  columnPlaces,
  domainFor,
  garbow,
  histScene,
  humpText,
  koszykow,
  lista,
  ms,
  rangesText,
  readLabel,
  sesji,
  thresholdFormula,
  topText,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'chmura' | 'koszyki' | 'spadanie' | 'liczby' | 'waskie' | 'szerokie' | 'poczatek' | 'odpowiedz';

export interface State {
  phase: Phase;
  /** Średni czas klatki każdej z 300 sesji (ms). */
  values: Float64Array;
  /** „Drugi dzień": inne 300 sesji z tego samego świata. */
  day2: Float64Array;
  /** Wysokość klocka w chmurze (0…1 w pasie nad osią). */
  jitter: Float64Array;
  /** Szerokość i początek koszyków w tej fazie (ms). */
  width: number;
  origin: number;
}

export const PREDICT_NARROW = '0.4-p-waskie';

function setup(env: Env): State {
  const r = env.rng(STREAM_MAIN + 1);
  return {
    phase: 'pytanie',
    values: drawDay(env, STREAM_MAIN, 0),
    day2: drawDay(env, STREAM_MAIN, 1),
    jitter: Float64Array.from({ length: N_SESSIONS }, () => r.float()),
    width: WIDTH,
    origin: ORIGIN,
  };
}

const param = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

/** Koszyki fazy i koszyki „wzorcowe" (2 ms od 6 ms) — według nich wybieramy sesję do wzoru. */
const binsOf = (s: State): Bins => makeBins(s.values, s.origin, s.width);
const baseBins = (s: State): Bins => makeBins(s.values, ORIGIN, WIDTH);
/**
 * Położenia dwóch skupisk tak, jak pokazał je krok 4: środki koszyków z garbami przy szerokości WIDTH od ORIGIN.
 * Gdy reguła nie widzi tam dokładnie dwóch garbów — czasy klatki klas sprzętu ze świata.
 */
function clusterCenters(s: State): [number, number] {
  const b = baseBins(s);
  const p = humps(b.counts);
  if (p.length !== 2) return [STRONG_MS, WEAK_MS];
  const c = p.map((x) => leftEdge(b, x.index) + b.width / 2).sort((x, y) => x - y);
  return [c[0], c[1]];
}
/** Wyróżniona sesja i kolejność układania — liczone raz na zestaw danych (klatki animacji wołają je często). */
const orderCache = new WeakMap<Float64Array, number[]>();
/** Kolejność układania w kolumnach: wyróżniona sesja leży na dole, reszta według numerów. */
function orderOf(s: State): number[] {
  const hit = orderCache.get(s.values);
  if (hit) return hit;
  const h = pickHighlight(s.values, baseBins(s));
  const out = [h, ...Array.from({ length: s.values.length }, (_, i) => i).filter((i) => i !== h)];
  orderCache.set(s.values, out);
  return out;
}
const highlightOf = (s: State): number => orderOf(s)[0];
const domainOf = (s: State, b: Bins): [number, number] => domainFor(s.phase === 'poczatek' ? ORIGIN_SLIDER.min : ORIGIN, b.end);

/** Przegląd wszystkich ustawień suwaków (krok 8) — liczony raz na zestaw danych. */
const sweepCache = new WeakMap<Float64Array, { everywhere: number[]; checked: number; good: number }>();
function sweep(values: Float64Array): { everywhere: number[]; checked: number; good: number } {
  const hit = sweepCache.get(values);
  if (hit) return hit;
  const ws = checkWidths();
  let good = 0;
  for (const w of ws) for (const a of ORIGINS) if (humpCount(values, a, w) === 2) good++;
  const out = { everywhere: widthsTwoEverywhere(values), checked: ws.length * ORIGINS.length, good };
  sweepCache.set(values, out);
  return out;
}

// ───────────────────────────── drobne teksty ─────────────────────────────

const skupisk = (k: number): string => fmtCount(k, 'skupisko', 'skupiska', 'skupisk');
const listaMs = (xs: readonly number[]): string => `${lista(xs.map((x) => fmtNum(x)))} ms`;
/** Środki koszyków z garbami: „16 i 25 ms". */
const peakCenters = (b: Bins, peaks: readonly Peak[]): string => listaMs(peaks.map((p) => leftEdge(b, p.index) + b.width / 2));
/** „koszyki 14–16 i 24–26 ms". */
const peakBins = (b: Bins, peaks: readonly Peak[]): string => lista(peaks.map((p) => binRange(b, p.index)));
const RULE_WORDS = `słupki po obu stronach opadają o co najmniej ${fmtInt(PROM_MIN)} sesje i o ${fmtInt(PROM_PCT)}% najwyższego słupka, zanim zacznie się wyższy garb albo koniec wykresu`;

/** Zdanie o kształcie przy danej liczbie garbów. */
function shapeSentence(k: number): string {
  if (k >= 3) return `Zamiast dwóch gładkich wzgórz widać poszarpany grzebień: reguła liczy ${garbow(k)}.`;
  if (k === 2) return 'Przy tej szerokości reguła widzi dwa garby.';
  return `Przy tej szerokości reguła widzi ${garbow(k)}.`;
}

// ───────────────────────────── obraz ─────────────────────────────

function day2Of(s: State, b: Bins): { bins: Bins; peaks: Peak[]; title: string } {
  const b2 = makeBins(s.day2, b.origin, b.width);
  const p2 = humps(b2.counts);
  return { bins: b2, peaks: p2, title: `drugi dzień: inne ${sesji(s.day2.length)}, ${humpText(p2.length)}` };
}

function highlightLabel(s: State, b: Bins): LabelItem {
  const h = highlightOf(s);
  const k = binOf(b, s.values[h]);
  return readLabel('wskazana', MAIN.x0, READ_Y, `sesja ${fmtInt(h + 1)}: ${ms(round2(s.values[h]))} → koszyk ${binRange(b, k)}`, 'left', 'orange', ['wskazana']);
}

function view(s: State, env: Env): SceneSpec {
  void env;
  const b = binsOf(s);
  const domain = domainOf(s, b);
  const base = { camera: CAM_MAIN, frame: MAIN, values: s.values, domain, jitter: s.jitter, order: orderOf(s) };
  const peaks = humps(b.counts);
  const top = tallest(b.counts);
  const humpLabels = [readLabel('lewy', MAIN.x0, READ_Y, humpText(peaks.length), 'left', 'accent', ['garby']), readLabel('prawy', MAIN.x1, READ_Y, topText(top), 'right')];
  const yAxis = { title: 'liczba sesji' };
  const unit = '1 klocek = 1 sesja';
  switch (s.phase) {
    case 'pytanie':
    case 'chmura':
      return histScene({
        ...base,
        bins: null,
        layout: 'cloud',
        look: { highlight: -1 },
        yAxis: null,
        labels: [],
        caption: `${sesji(s.values.length)} jako klocki: każdy stoi nad swoim średnim czasem klatki. Wysokość w pasie nic nie znaczy.`,
      });
    case 'koszyki':
      return histScene({
        ...base,
        bins: b,
        layout: 'cloud',
        look: { highlight: -1 },
        yAxis: null,
        labels: [readLabel('lewy', MAIN.x0, READ_Y, `${koszykow(b.count)} po ${ms(b.width)}`, 'left', undefined, ['krawedzie'])],
        caption: `Cienkie pionowe linie to krawędzie koszyków: co ${ms(b.width)}, od ${ms(b.origin)}.`,
      });
    case 'spadanie':
    case 'liczby': {
      const sum = b.counts.reduce((a, c) => a + c, 0);
      const labels = [highlightLabel(s, b)];
      if (s.phase === 'liczby') labels.push(readLabel('prawy', MAIN.x1, READ_Y, `razem: ${sesji(sum)}`, 'right'));
      return histScene({
        ...base,
        bins: b,
        layout: 'columns',
        look: { highlight: highlightOf(s) },
        yAxis,
        countLabels: s.phase === 'liczby',
        labels,
        unitLabel: unit,
        caption: s.phase === 'spadanie' ? 'Klocki stoją w kolumnach koszyków. Pomarańczowy klocek to sesja z wzoru.' : 'Liczba nad słupkiem to liczba sesji w koszyku — wysokość słupka.',
      });
    }
    case 'waskie':
    case 'odpowiedz':
      return histScene({
        ...base,
        bins: b,
        layout: 'columns',
        look: { highlight: -1 },
        yAxis,
        countLabels: s.phase === 'odpowiedz',
        peaks,
        day2: day2Of(s, b),
        labels: humpLabels,
        unitLabel: unit,
        caption:
          s.phase === 'waskie'
            ? `Koszyki po ${ms(b.width)}. Strzałki: garby według reguły. Na górze ten sam rachunek dla innego dnia.`
            : `Koszyki po ${ms(b.width)} od ${ms(b.origin)}. Strzałki: garby według reguły, w obu dniach.`,
      });
    case 'szerokie':
    case 'poczatek':
      return histScene({
        ...base,
        bins: b,
        layout: 'columns',
        look: { highlight: -1 },
        yAxis,
        peaks,
        labels: humpLabels,
        unitLabel: unit,
        caption: `Koszyki po ${ms(b.width)} od ${ms(b.origin)}. Strzałki: garby według reguły.`,
      });
  }
}

// ───────────────────────────── animacja: klocki spadają ─────────────────────────────

/** Ile klocków spada po kolei (powoli), zanim reszta spadnie naraz. */
const SLOW_DROPS = 6;

function replaceActor(spec: SceneSpec, id: string, actor: ActorSpec): SceneSpec {
  return { ...spec, actors: spec.actors.map((a) => (a.id === id ? actor : a)) };
}

/** Obraz stanu dla klatek animacji — liczony raz na stan (view nie zależy od env). */
const frameCache = new WeakMap<State, SceneSpec>();
function frameView(s: State, env: Env): SceneSpec {
  const hit = frameCache.get(s);
  if (hit) return hit;
  const spec = view(s, env);
  frameCache.set(s, spec);
  return spec;
}

function dropFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const from = frameView(prev, env);
  const to = frameView(next, env);
  const b = binsOf(next);
  const domain = domainOf(next, b);
  const order = orderOf(next);
  const h = highlightOf(next);
  const cloud = cloudBlocks(next.values, next.jitter, MAIN, domain, { highlight: h });
  const places = columnPlaces(next.values, b, MAIN, domain, order, tallest(b.counts));
  const target = new Map<string | number, BlockItem>();
  for (const a of to.actors) if (a.id === 'sesje' && a.kind === 'blocks') for (const it of a.items) target.set(it.key, it);
  const items: BlockItem[] = [];
  order.forEach((i, j) => {
    const c = cloud[i];
    const dest = target.get(c.key);
    const p = places[i];
    if (!dest || !p) {
      items.push(c);
      return;
    }
    const q = j < SLOW_DROPS ? phase(t, 0.04 + j * 0.08, 0.16 + j * 0.08) : phase(t, 0.62, 0.95);
    const s0 = c.size as Vec3;
    const s1 = dest.size as Vec3;
    items.push({ ...dest, pos: lerp3(c.pos, dest.pos, q), size: [lerp(s0[0], s1[0], q), lerp(s0[1], s1[1], q), lerp(s0[2], s1[2], q)] });
  });
  const fromLabels = from.actors.find((a) => a.id === 'podpisy');
  const toLabels = to.actors.find((a) => a.id === 'podpisy');
  const labels = mixLabels(fromLabels?.kind === 'labels' ? fromLabels.items : [], toLabels?.kind === 'labels' ? toLabels.items : [], phase(t, 0.85, 1));
  const yAxis = to.actors.find((a) => a.id === 'os-y');
  let spec = replaceActor(to, 'sesje', { kind: 'blocks', id: 'sesje', shape: 'box', items });
  spec = replaceActor(spec, 'podpisy', { kind: 'labels', id: 'podpisy', items: labels });
  if (yAxis && yAxis.kind === 'axis') spec = replaceActor(spec, 'os-y', { ...yAxis, opacity: phase(t, 0.6, 1) });
  return { ...spec, caption: 'Klocki spadają do swoich koszyków.' };
}

// ───────────────────────────── predykcja (krok 5) ─────────────────────────────

const predictNarrow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NARROW,
  title: 'węższe koszyki',
  prompt: `Zwężamy koszyki z ${ms(WIDTH)} do ${ms(WIDTH_NARROW)} — ${krotnie(WIDTH / WIDTH_NARROW)} węższe. **Co zobaczysz?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'Ten sam kształt, tylko dokładniej.' },
      { id: 'b', text: 'Poszarpany grzebień: słupki po kilka sesji i wiele „szczytów”.' },
      { id: 'c', text: 'Jeden wysoki słupek.' },
    ],
  },
  hints: [
    `Ile sesji wpadnie średnio do jednego koszyka, gdy koszyków będzie ${krotnie(WIDTH / WIDTH_NARROW)} więcej?`,
    `Przy ${ms(WIDTH)} najwyższe słupki mają po kilkadziesiąt sesji. Podziel to przez ${fmtInt(WIDTH / WIDTH_NARROW)}: zostaje po kilka. Przy kilku sesjach jedna sesja więcej albo mniej zmienia słupek o dużą część.`,
    `Każdy stary koszyk dzieli się na ${fmtInt(WIDTH / WIDTH_NARROW)} wąskich. Sesje rozkładają się w nich przypadkowo, więc sąsiednie słupki mają raz jedną sesję, raz kilka. Każdy słupek wyższy od sąsiadów wygląda jak szczyt — a takich słupków będą dziesiątki.`,
  ],
  explanation: 'Wąskie koszyki nie dodają informacji, tylko dzielą te same sesje na mniejsze porcje. Im mniej sesji w koszyku, tym bardziej o jego wysokości decyduje przypadek.',
  reveal(answer, state) {
    const s = state as State;
    const b = binsOf(s);
    const k = humps(b.counts).length;
    const truthText = `przy ${ms(b.width)}: ${koszykow(b.count)}, najwyższy słupek ma ${sesji(tallest(b.counts))}, a reguła z odczytu liczy ${fmtCount(k, 'wystający słupek', 'wystające słupki', 'wystających słupków')}`;
    if (answer === 'b') {
      return {
        truthText,
        verdict: 'trafione',
        comment:
          k >= 3
            ? 'Tak: mało sesji w koszyku daje grzebień, którego ząbki są dziełem przypadku.'
            : 'Tak przy wąskich koszykach bywa zwykle. Suwak stoi teraz na szerszych koszykach, więc grzebienia akurat nie widać — przesuń go w lewo.',
      };
    }
    if (answer === 'a') {
      return {
        truthText,
        verdict: 'daleko',
        comment: 'To najczęstsza intuicja: węższe = dokładniejsze. Ale węższy koszyk mieści mniej sesji, a im mniej sesji, tym większą część wysokości ustala przypadek. Obraz robi się głośniejszy, nie dokładniejszy.',
      };
    }
    return {
      truthText,
      verdict: 'daleko',
      comment: 'Jeden wysoki słupek dałyby bardzo szerokie koszyki: wtedy wszystkie sesje trafiają do jednego albo dwóch. Wąskie koszyki robią odwrotnie — rozdrabniają sesje na wiele niskich słupków.',
    };
  },
  samples: { correct: 'b', wrong: 'a' },
};


// ───────────────────────────── kroki ─────────────────────────────

const STEP_ORDER = ['chmura', 'koszyki', 'spadanie', 'liczby', 'waskie', 'szerokie', 'poczatek', 'odpowiedz'] as const;

const steps: Array<Step<State>> = [
  {
    id: 'chmura',
    title: `${fmtInt(N_SESSIONS)} sesji w chmurze`,
    what: (s) => {
      const [lo, hi] = extent(s.values);
      return `Każdy klocek to jedna sesja z Areny. Stoi nad swoim średnim czasem klatki na osi poziomej, a wysokość w pasie jest przypadkowa — tylko po to, żeby klocki nie wchodziły na siebie. Najkrótszy czas to ${ms(round2(lo))}, najdłuższy ${ms(round2(hi))}. W niektórych miejscach klocki stoją gęściej, ale „gęściej” nie da się ani policzyć, ani porównać z innym dniem.`;
    },
    why: () =>
      `Oko widzi skupiska, ale nie poda liczby i łatwo daje się zwieść. Potrzebny jest przepis, który zamieni chmurę w liczby. Tym przepisem jest [[histogram]] (histogram): tniemy oś na równe kawałki i liczymy sesje w każdym. Następny krok robi pierwsze cięcie.`,
    apply: (s) => ({ ...s, phase: 'chmura', width: WIDTH, origin: ORIGIN }),
  },
  {
    id: 'koszyki',
    title: 'Koszyki',
    what: (s) => {
      const b = binsOf(s);
      const hi = extent(s.values)[1];
      return `Tniemy oś czasu klatki na równe przedziały po ${ms(b.width)}, zaczynając od ${ms(b.origin)}: ${binRange(b, 0)}, ${binRange(b, 1)} i tak dalej, aż ostatni obejmie najdłuższy czas (${ms(round2(hi))}). Każdy przedział to [[koszyk]] (bin), a jego długość na osi to [[szerokość koszyka]] (bin width). Cienkie pionowe linie na scenie to krawędzie koszyków. Wyszło ${koszykow(b.count)}.`;
    },
    why: (s) => {
      const b = binsOf(s);
      const before = b.below === 0 ? 'żadna sesja nie wypada przed pierwszym koszykiem' : `przed pierwszym koszykiem zostaje tylko ${sesji(b.below)}`;
      return `Koszyki zamieniają pytanie „gdzie jest gęsto?” na pytanie „ile sesji jest w przedziale?” — a to już da się policzyć. Początek ${ms(b.origin)} leży poniżej najkrótszego czasu, więc ${before}. Koniec to pierwsza krawędź nad najdłuższym czasem. Teraz każdą sesję trzeba przypisać do jej koszyka.`;
    },
    formulas: (s) => {
      const b = binsOf(s);
      return [{ ...binCountFormula(b), note: `Koniec ${ms(b.end)} to pierwsza krawędź nad najdłuższym czasem (${ms(round2(extent(s.values)[1]))}).` }];
    },
    apply: (s) => ({ ...s, phase: 'koszyki', width: WIDTH, origin: ORIGIN }),
  },
  {
    id: 'spadanie',
    title: 'Klocki spadają do koszyków',
    what: (s) => {
      const b = binsOf(s);
      const h = highlightOf(s);
      const v = round2(s.values[h]);
      const d = round2(v - b.origin);
      const q = (v - b.origin) / b.width;
      const k = Math.floor(q);
      return `Każda sesja spada do swojego koszyka i staje na klockach, które już tam leżą. Pomarańczowy klocek to sesja ${fmtInt(h + 1)}: ${ms(v)}. Odejmujemy początek: ${fmtNum(v)} − ${fmtNum(b.origin)} = ${fmtNum(d)}. Dzielimy przez szerokość: ${fmtNum(d)} / ${fmtNum(b.width)} = ${fmtNum(q, 4)}. Część całkowita to ${fmtInt(k)} — tyle pełnych koszyków leży przed sesją — więc trafia ona do koszyka numer ${fmtInt(k + 1)}, czyli ${binRange(b, k)}.`;
    },
    why: () =>
      'Ten sam rachunek robi `np.histogram` w Pythonie i `FLOOR` w SQL: odejmij początek, podziel przez szerokość, weź część całkowitą. Każdą sesję liczymy osobno i niezależnie od innych, więc kolejność nie ma znaczenia. Pionowa oś liczy teraz sesje: jeden klocek to jedna sesja, a wysokość klocka dobieramy tak, żeby najwyższa kolumna sięgała szczytu wykresu. W następnym kroku odczytamy wysokości kolumn jako liczby.',
    formulas: (s) => binNumberFormulas(s.values[highlightOf(s)], binsOf(s)),
    apply: (s) => ({ ...s, phase: 'spadanie', width: WIDTH, origin: ORIGIN }),
    animate: {
      duration: 6,
      frame: dropFrame,
      lead: 'Każdy klocek spada do koszyka, w którym leży jego czas klatki. Najpierw kilka po kolei, potem reszta naraz.',
    },
  },
  {
    id: 'liczby',
    title: 'Wysokość = liczba',
    what: (s) => {
      const b = binsOf(s);
      const top = tallest(b.counts);
      const sum = b.counts.reduce((a, c) => a + c, 0);
      const tops = b.counts.map((c, k) => (c === top ? k : -1)).filter((k) => k >= 0);
      const where = tops.length === 1 ? `koszyk ${binRange(b, tops[0])}` : `koszyki ${lista(tops.map((k) => binRange(b, k)))}`;
      const h = highlightOf(s);
      const k = binOf(b, s.values[h]);
      const edge = leftEdge(b, k + 1);
      const all = b.below === 0 ? `Razem ${sesji(sum)}: każda sesja policzona dokładnie raz.` : `Razem ${sesji(sum)}; ${sesji(b.below)} leży przed pierwszym koszykiem i liczymy ją osobno.`;
      return `Nad każdym słupkiem stoi liczba sesji w koszyku. Najwyższy słupek ma ${sesji(top)}: ${where}. ${all} Reguła krawędzi: koszyk obejmuje lewą krawędź, a prawej nie. Sesja z czasem dokładnie ${ms(edge)} trafiłaby więc do koszyka ${binRange(b, k + 1)}, a nie do ${binRange(b, k)}.`;
    },
    why: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const shape = p.length === 2 ? `Widać dwa skupiska: wokół ${peakCenters(b, p)}.` : `Słupki układają się w ${skupisk(p.length)}.`;
      return `Ten obraz to [[rozkład]] (distribution) czasów klatki: gdzie na osi sesji jest dużo, a gdzie mało. Histogram jest jego opisem — a nie jedną liczbą, jak średnia. ${shape} Zanim powiemy to szefowi, sprawdzimy, czy kształt nie jest złudzeniem samego wykresu: co się stanie przy innej szerokości koszyka?`;
    },
    formulas: (s) => {
      const b = binsOf(s);
      const sum = b.counts.reduce((a, c) => a + c, 0);
      const expr: LiveFormula['expr'] = [];
      b.counts.forEach((c, k) => {
        if (k > 0) expr.push('+');
        expr.push({ label: `koszyk ${binRange(b, k)}`, value: c, text: fmtInt(c), tag: 'wysokosci' });
      });
      return [
        {
          result: { label: 'suma wysokości słupków', value: sum, text: fmtInt(sum), tag: 'sesje' },
          expr,
          note: 'Wysokość słupka = liczba sesji w koszyku. Najedź na składnik: podświetlą się liczby nad słupkami.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'liczby', width: WIDTH, origin: ORIGIN }),
  },
  {
    id: 'waskie',
    title: 'Za wąsko: szum',
    predict: predictNarrow,
    controls: ['szerokosc'],
    what: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const d2 = makeBins(s.day2, b.origin, b.width);
      const p2 = humps(d2.counts);
      const near = p.filter((x) => p2.some((y) => Math.abs(x.index - y.index) <= 1)).length;
      const compare =
        p.length >= 3
          ? ` Tylko ${fmtInt(near)} z ${garbow(p.length)} pierwszego dnia ${plural(near, 'ma', 'mają', 'ma')} garb drugiego dnia w tym samym koszyku albo tuż obok.`
          : '';
      return `Koszyki mają teraz po ${ms(b.width)}; jest ich ${fmtInt(b.count)}, a najwyższy słupek ma ${sesji(tallest(b.counts))}. [[garb|Garb]] (peak, hump) to słupek albo równy rząd słupków, który wyraźnie wystaje ponad sąsiadów; reguła z odczytu liczy go tylko wtedy, gdy ${RULE_WORDS}. Strzałki stoją nad garbami. ${shapeSentence(p.length)} Na górze „drugi dzień”: inne ${sesji(s.day2.length)} z tej samej Areny w tych samych koszykach — ${garbow(p2.length)}.${compare} Suwakiem pod kartą zmienisz szerokość.`;
    },
    why: (s) => {
      const b = binsOf(s);
      const perBin = s.values.length / b.count;
      const k = humps(b.counts).length;
      const per = `Przy ${ms(b.width)} na koszyk przypada średnio ${fmtNum(s.values.length)} / ${fmtInt(b.count)} = ${fmtNum(perBin, 1)} ${plural(Number(fmtNum(perBin, 1).replace(',', '.')), 'sesja', 'sesje', 'sesji', 'sesji')}.`;
      const head =
        k >= 3
          ? `Strzałki w obu dniach stoją w różnych miejscach — to [[szum]] (noise): przypadkowe skoki, które przy innych danych wypadają gdzie indziej. ${per} Przy kilku sesjach w koszyku jedna sesja więcej albo mniej zmienia słupek o sporą część. To, co zmienia się z dnia na dzień, nie jest cechą Areny. Węższe koszyki nie dają dokładniejszego obrazu, tylko głośniejszy.`
          : `${per} Przy takiej liczbie sesji w koszyku przypadek nie rządzi wysokością słupków, więc grzebienia nie widać. Przesuń suwak w lewo, do wąskich koszyków: zobaczysz [[szum]] (noise) — przypadkowe skoki, które przy innych danych wypadają gdzie indziej.`;
      return `${head} Następny krok idzie w drugą stronę: bardzo szerokie koszyki.`;
    },
    formulas: (s) => {
      const b = binsOf(s);
      return [binCountFormula(b), thresholdFormula(b)];
    },
    apply: (s, env) => ({ ...s, phase: 'waskie', width: param(env, 'szerokosc', WIDTH_NARROW), origin: ORIGIN }),
  },
  {
    id: 'szerokie',
    title: 'Za szeroko: zatarty kształt',
    what: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const all = lista(b.counts.map((_, k) => binRange(b, k)));
      const [cf, cs] = clusterCenters(s);
      const kf = binOf(b, cf);
      const ks = binOf(b, cs);
      const both =
        kf === ks
          ? `Oba skupiska — wokół ${ms(cf)} i wokół ${ms(cs)} — wpadają do jednego koszyka ${binRange(b, kf)}.`
          : `Skupisko wokół ${ms(cf)} wpada do koszyka ${binRange(b, kf)}, a skupisko wokół ${ms(cs)} do ${kf + 1 === ks ? 'sąsiedniego koszyka' : 'koszyka'} ${binRange(b, ks)}.`;
      const verdict = p.length === 1 ? `Dołek między nimi zniknął: reguła widzi jeden garb, w koszyku ${binRange(b, p[0].index)}.` : `Reguła widzi ${garbow(p.length)}.`;
      return `Szerokość ${ms(b.width)}: ${koszykow(b.count)} — ${all}. ${both} ${verdict}`;
    },
    why: () =>
      'Za grube koszyki wrzucają do jednego worka sesje z obu stron dołka, więc dołek znika z obrazu. Wykres wygląda spokojnie i pewnie, a właśnie schował różnicę, której szukamy. Między szumem a zatarciem leży zakres szerokości, przy których kształt widać. Ale szerokość to nie jedyne ustawienie histogramu — następny krok przesuwa same krawędzie.',
    formulas: (s) => {
      return [binCountFormula(binsOf(s))];
    },
    apply: (s) => ({ ...s, phase: 'szerokie', width: WIDTH_WIDE, origin: ORIGIN }),
  },
  {
    id: 'poczatek',
    title: 'Początek koszyków też ma znaczenie',
    controls: ['poczatek'],
    what: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const byOrigin = ORIGINS.map((a) => humpCount(s.values, a, b.width));
      const counts = [...new Set(byOrigin)].sort((x, y) => y - x);
      const parts = counts.map((c) => {
        const at = ORIGINS.filter((_, i) => byOrigin[i] === c);
        return `przy ${at.length === 1 ? 'początku' : 'początkach'} ${rangesText(runsOf(at, ORIGINS))} — ${garbow(c)}`;
      });
      const summary = counts.length === 1 ? `Przy każdym początku od ${ms(ORIGIN_SLIDER.min)} do ${ms(ORIGIN_SLIDER.max)} reguła widzi tyle samo: ${garbow(counts[0])}.` : `Przegląd wszystkich położeń: ${parts.join('; ')}.`;
      return `Szerokość zostaje ${ms(b.width)}, a suwakiem pod kartą przesuwasz początek pierwszego koszyka od ${ms(ORIGIN_SLIDER.min)} do ${ms(ORIGIN_SLIDER.max)}. Teraz początek to ${ms(b.origin)}: koszyki ${binRange(b, 0)}, ${binRange(b, 1)}… i ${garbow(p.length)} według reguły. ${summary} Dane się nie zmieniają — przesuwa się tylko siatka.`;
    },
    why: (s) => {
      const b = binsOf(s);
      const byOrigin = new Set(ORIGINS.map((a) => humpCount(s.values, a, b.width)));
      if (byOrigin.size === 1) {
        return `Gdzie wypadną krawędzie, decyduje o tym, czy dołek trafi na granicę dwóch koszyków, czy w środek jednego. W tych danych przesuwanie siatki nic nie zmienia: przy każdym początku reguła widzi ${garbow([...byOrigin][0])}. Tak nie musi być — garb, który znika po przesunięciu siatki, nie jest pewny. W ostatnim kroku sprawdzimy węższe koszyki.`;
      }
      return `Gdzie wypadną krawędzie, decyduje o tym, czy dołek trafi na granicę dwóch koszyków, czy w środek jednego. Garb, który znika po przesunięciu siatki o ${ms(ORIGIN_SLIDER.step)}, nie jest pewny. Pewny jest kształt, który przeżywa każde przesunięcie. Przy szerokości ${ms(b.width)} ta próba wychodzi różnie — w ostatnim kroku sprawdzimy węższe koszyki.`;
    },
    formulas: (s) => {
      const b = binsOf(s);
      const origin = { label: 'początek', value: b.origin, text: fmtNum(b.origin), tag: 'krawedzie' };
      const width = { label: 'szerokość', value: b.width, text: fmtNum(b.width) };
      const before = 2;
      return [
        {
          result: { label: `lewa krawędź koszyka ${fmtInt(before + 1)}`, value: leftEdge(b, before), text: fmtNum(leftEdge(b, before)), tag: 'krawedzie' },
          expr: [origin, '+', { label: 'liczba koszyków przed nim', value: before, text: fmtInt(before) }, '×', width],
          note: `Krawędzie to początek, początek + szerokość, początek + ${fmtInt(before)} × szerokość… Suwak przesuwa wszystkie naraz.`,
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'poczatek', width: WIDTH_ORIGIN_STEP, origin: param(env, 'poczatek', ORIGIN) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź: kształt, który przeżywa',
    what: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const sw = sweep(s.values);
      const runs = runsOf(sw.everywhere, WIDTHS);
      const range =
        runs.length > 0
          ? `Przegląd wszystkich ustawień: dwa garby przy każdym z ${poczatkowGen(ORIGINS.length)} wychodzą dla szerokości ${rangesText(runs)}.`
          : `Przegląd wszystkich ustawień: nie ma szerokości, przy której dwa garby wychodzą dla każdego z ${poczatkowGen(ORIGINS.length)}.`;
      const d2 = day2Of(s, b);
      const day = `Drugi dzień w tych samych koszykach: ${garbow(d2.peaks.length)}${d2.peaks.length === 2 ? `, w koszykach ${peakBins(d2.bins, d2.peaks)}` : ''}.`;
      return `Wracamy do koszyków po ${ms(b.width)} od ${ms(b.origin)}: ${garbow(p.length)}${p.length > 0 ? `, w koszykach ${peakBins(b, p)}` : ''}. ${range} ${day}`;
    },
    why: (s) => {
      const b = binsOf(s);
      const p = humps(b.counts);
      const d2 = humps(makeBins(s.day2, b.origin, b.width).counts);
      const sw = sweep(s.values);
      const two = p.length === 2 && d2.length === 2 && sw.everywhere.length > 0;
      const answer =
        two && sw.good === sw.checked
          ? `Odpowiedź dla szefa: czasy klatki w Arenie mają dwa skupiska, wokół ${peakCenters(b, p)}, i to nie jest wymysł wykresu — przeżywają zmianę szerokości, zmianę początku i drugi dzień. Są więc dwie grupy sesji o różnej wydajności.`
          : two
            ? `Odpowiedź dla szefa: czasy klatki w Arenie mają dwa skupiska, wokół ${peakCenters(b, p)}: dwa garby wychodzą przy każdym początku dla szerokości ${rangesText(runsOf(sw.everywhere, WIDTHS))} i w drugim dniu. Przy części sprawdzonych ustawień kształt bywa zatarty — odpowiedź jest prawdopodobna, ale trzeba ją jeszcze potwierdzić większą liczbą sesji.`
            : 'W tym przebiegu kształt nie przechodzi wszystkich prób, więc uczciwa odpowiedź brzmi: „nie wiem jeszcze” — potrzeba więcej danych albo innego dnia.';
      return `${answer} Skąd się biorą, rozbijemy w lekcji 1.7. Zasada na każdy histogram w pracy: obejrzyj kilka szerokości i kilka początków, porównaj z innym dniem i ufaj tylko kształtowi, który przeżywa wszystkie te zmiany.`;
    },
    formulas: (s) => {
      const sw = sweep(s.values);
      return [
        {
          result: { label: 'odsetek ustawień z dwoma garbami', value: sw.good / sw.checked, text: fmtPct(sw.good / sw.checked) },
          expr: [{ label: 'ustawienia z dwoma garbami', value: sw.good, text: fmtInt(sw.good) }, '/', { label: 'wszystkie sprawdzone ustawienia', value: sw.checked, text: fmtInt(sw.checked) }],
          note: `Sprawdzone ustawienia: szerokości od ${fmtNum(CHECK_WIDTHS.from)} do ${ms(CHECK_WIDTHS.to)} co ${ms(WIDTH_SLIDER.step)} (${fmtInt(checkWidths().length)}) razy ${poczatkowNom(ORIGINS.length)} (od ${fmtNum(ORIGIN_SLIDER.min)} do ${ms(ORIGIN_SLIDER.max)} co ${ms(ORIGIN_SLIDER.step)}).`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', width: WIDTH, origin: ORIGIN }),
  },
];

/** „9 początków” w dopełniaczu po „każdego z”. */
function poczatkowGen(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'początku' : 'początków'}`;
}
const poczatkowNom = (n: number): string => fmtCount(n, 'początek', 'początki', 'początków');

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 0.4: STEP_ORDER nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (tests/lessons/0.4.test.ts, „przebieg domyślny"): dwa garby dla każdej szerokości
 * 1,25–3,5 ms przy początku 6 ms (także w strumieniu zadania 1), nie dwa dla ≤ 0,75 i ≥ 6 ms, przy 8 ms jeden,
 * przy 4 ms początki z dwoma i z jednym garbem, drugi dzień przy 2 ms — dwa; przegląd kroku 8: dokładnie 1,25–3,5 ms.
 */
export const DEFAULT_SEED_0_4 = 84;

const lesson: Lesson<State> = {
  id: '0.4',
  title: 'Jeden garb czy dwa?',
  part: 0,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_0_4,
  question: (s) => {
    const [lo, hi] = extent(s.values);
    return `Masz średni czas klatki z **${fmtInt(s.values.length)}** wczorajszych sesji w Arenie — jedna liczba na sesję, od ok. ${ms(Math.floor(lo), 0)} do ok. ${ms(Math.ceil(hi), 0)}. Szef pyta: „Czy w Arenie jest jeden typowy czas klatki, czy dwie grupy graczy z różną wydajnością?” **Jak to zobaczyć — i jak nie dać się oszukać wykresowi?**`;
  },
  params: [
    {
      id: 'szerokosc',
      label: 'Szerokość koszyka',
      help: 'Długość jednego koszyka na osi czasu klatki. Początek koszyków zostaje bez zmian.',
      kind: 'slider',
      default: WIDTH_NARROW,
      min: WIDTH_SLIDER.min,
      max: WIDTH_SLIDER.max,
      step: WIDTH_SLIDER.step,
      format: (v) => ms(v),
    },
    {
      id: 'poczatek',
      label: 'Początek pierwszego koszyka',
      help: 'Gdzie leży lewa krawędź pierwszego koszyka. Szerokość zostaje bez zmian.',
      kind: 'slider',
      default: ORIGIN,
      min: ORIGIN_SLIDER.min,
      max: ORIGIN_SLIDER.max,
      step: ORIGIN_SLIDER.step,
      format: (v) => ms(v),
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: kolejność kroków. */
export const STEP_IDS: readonly string[] = STEP_ORDER;
