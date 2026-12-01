/**
 * LEKCJA 8.H5 „Test Getisa–Orda” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.H5.md. Miara karty to Gi* woksela przy telebimie; kroki dochodzą do wszystkich 63 wokseli
 * i poprawki na wielokrotność. Kluczowy obraz (Arena w rzucie 3D z kulkami Gi*, pas dolny z sumami, paskiem Gi* i wykresem
 * Benjaminiego–Hochberga) — scene.ts. Świat bez efektu (dzwon i tasowanie) pojawia się w kroku „tasowanie”.
 */
import { ease } from '../../engine/anim';
import { bandFromPx, buildTestCard, drawPerData, formula, normalNull, term, type Assumption, type CardCtx, type CardStep } from '../../engine/testCard';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, plural, verbFor } from '../../engine/format';
import type { ActorSpec, Env, LabelItem, LiveFormula, PredictTask } from '../../engine/types';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { noiseFor, traps } from './traps';
import { ALPHA, ARENA, BH_COLD, BH_COUNT, BH_HOT, BONF_COUNT, CELLS, DEFAULT_MAP, DEFAULT_SEED_H5, EXAMPLE, MAIN, MAIN_BH, MAIN_HITS, MAIN_P, NX, NY, NZ, RAW_COLD, RAW_COUNT, RAW_HITS, RAW_HOT, RESAMPLES, STREAM_NOISE, VALUES, VOXEL_M, giStar, giTest, hoodInfo, hoodValues, litOf, moranI, neighborList, noiseMap, shuffleGi, voxelBox, type GiMap } from './model';
import { LAYER_GAP, arenaActors, bhActors, fmtPv, projector, pruneHidden, screenAt, stripActors, sumsActors } from './scene';

export interface Data {
  values: number[];
}
type C = CardCtx<Data>;

// ───────────────────────────── liczby przykładu (woksel przy telebimie) ─────────────────────────────

const INFO = hoodInfo('sciana');
const K = INFO.k[EXAMPLE];
const EXAMPLE_VALUES = hoodValues(VALUES, EXAMPLE);
const EX = {
  k: K,
  sum: MAIN.sums[EXAMPLE],
  expected: MAIN.mean * K,
  factor: Math.sqrt((CELLS * K - K * K) / (CELLS - 1)),
  spread: MAIN.sd * Math.sqrt((CELLS * K - K * K) / (CELLS - 1)),
  z: MAIN.z[EXAMPLE],
  p: MAIN_P[EXAMPLE],
};
const MEAN3 = Number(MAIN.mean.toFixed(3));
const SD3 = Number(MAIN.sd.toFixed(3));
const FACTOR3 = Number(EX.factor.toFixed(3));
const BASE_P = fmtNum(CELLS * ALPHA, 2);
/** Odmiana przy każdej liczbie: „63 woksele”, „14 wokseli”, „1 woksel”. */
const wox = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
const places = (n: number): string => fmtCount(n, 'miejsce', 'miejsca', 'miejsc');
const tests = (n: number): string => fmtCount(n, 'test', 'testy', 'testów');
const shines = (n: number): string => verbFor(n, 'świeci', 'świecą', 'świeci');
/** „Pozostałe 3 woksele gasną” / „Pozostałych 10 wokseli gaśnie”. */
const restOf = (n: number, few: string, many: string): string => (plural(n, 'x', 'few', 'many') === 'few' ? `Pozostałe ${wox(n)} ${few}` : `Pozostałych ${wox(n)} ${many}`);
const K_MIN = Math.min(...INFO.k);
const K_MAX = Math.max(...INFO.k);
const SIGN = (v: number): number => Math.sign(v);

/** Woksele, które przeszły poprawkę: gorące od najsilniejszego, zimne od najsilniejszego. */
const BH_VOXELS = Array.from({ length: CELLS }, (_, v) => v).filter((v) => MAIN_BH[v]);
const HOT = BH_VOXELS.filter((v) => SIGN(MAIN.z[v]) > 0).sort((a, b) => MAIN.z[b] - MAIN.z[a]);
const COLD = BH_VOXELS.filter((v) => SIGN(MAIN.z[v]) < 0).sort((a, b) => MAIN.z[a] - MAIN.z[b]);

const range = (a: number, b: number): string => `od ${fmtNum(a)} do ${fmtNum(b)} m`;
const where = (voxels: readonly number[]): string => {
  const boxes = voxels.map(voxelBox);
  const span = (k: 'x' | 'y' | 'z'): string => range(Math.min(...boxes.map((b) => b[k][0])), Math.max(...boxes.map((b) => b[k][1])));
  return `x ${span('x')}, y ${span('y')}, z ${span('z')}`;
};
const dims = (): string => [0, 1, 2].map((k) => fmtInt(ARENA.max[k] - ARENA.min[k])).join(' × ');

// ───────────────────────────── kluczowy obraz ─────────────────────────────

const FRAME = bandFromPx(18, 360, 62, 334);
const TITLE_Y = bandFromPx(0, 1, 22, 23).y1;
const NOTE_Y = bandFromPx(0, 1, 42, 43).y1;
const LEFT = bandFromPx(14, 15, 0, 1).x0;
const VIEWS = [projector(FRAME, 0), projector(FRAME, LAYER_GAP)];

const noiseCache = new Map<number, { values: number[]; g: GiMap }>();
/** Mapa z samego szumu dla ziarna (krok „wszystkie”, przełącznik „mapa z samego szumu”). */
function noiseOf(env: Env): { values: number[]; g: GiMap } {
  let hit = noiseCache.get(env.seed);
  if (!hit) {
    const values = noiseMap(env.rng(STREAM_NOISE));
    hit = { values, g: giStar(values) };
    noiseCache.set(env.seed, hit);
  }
  return hit;
}

interface Over {
  /** Postęp gaszenia po poprawce (animacja kroku „poprawka”). */
  fade?: number;
  noise?: boolean;
}

function drawImage(c: C, over: Over = {}): ActorSpec[] {
  const gap = c.env.params.rozsun === true;
  const view = VIEWS[gap ? 1 : 0];
  const noise = over.noise ?? (c.stepId === 'wszystkie' && c.env.params.szum === true);
  const { values, g } = noise ? noiseOf(c.env) : { values: VALUES, g: MAIN };
  const rawLit = litOf(g.z, 'brak');
  const afterBh = c.reached('poprawka') || over.fade !== undefined;
  const spheresOn = c.reached('miara');
  const fade = over.fade ?? (afterBh ? 1 : 0);
  const lit = c.reached('wszystkie') ? rawLit : rawLit.map(() => false);
  const selOn = c.reached('dane') && !c.reached('wszystkie');
  const ruler = c.reached('miara') ? 1 : 0;
  const inSums = c.reached('dane') && !c.reached('wszystkie');
  const inStrip = c.stepId === 'wszystkie';
  const inBh = c.stepId === 'poprawka';
  // w animacji kroku „poprawka” pasek Gi* przechodzi w wykres BH (podpisy nie występują jednocześnie)
  const stripOp = over.fade !== undefined ? 1 - Math.min(1, 2 * over.fade) : inStrip ? 1 : 0;
  const bhOp = over.fade !== undefined ? Math.max(0, 2 * over.fade - 1) : inBh ? 1 : 0;
  const actors = arenaActors({
    ...view,
    gap: gap ? LAYER_GAP : 0,
    values,
    mean: g.mean,
    sd: g.sd,
    cubes: spheresOn ? 0.5 : 1,
    select: { voxel: EXAMPLE, hood: 'sciana', opacity: selOn ? 1 : 0 },
    spheres: { z: g.z, lit, keep: afterBh && !noise ? MAIN_BH : undefined, fade, opacity: spheresOn ? 1 : 0 },
  });
  const litCount = rawLit.filter(Boolean).length;
  const note = noise
    ? `mapa z samego szumu: ${shines(litCount)} ${fmtInt(litCount)} (w tym losowaniu)`
    : afterBh
      ? `po poprawce ${shines(BH_COUNT)} ${wox(BH_COUNT)}`
      : c.reached('wszystkie')
        ? `${shines(RAW_COUNT)} ${fmtInt(RAW_COUNT)}: ${fmtInt(RAW_HOT)} pomarańczowych i ${fmtInt(RAW_COLD)} niebieskich`
        : c.reached('miara')
          ? 'kulka tym większa, im dalej od zera leży Gi*'
          : c.reached('dane')
            ? `obrys: woksel przy telebimie i ${fmtCount(K - 1, 'sąsiad', 'sąsiedzi', 'sąsiadów')}`
            : `średnia ${fmtFixed(MAIN.mean, 3)} ms, odchylenie ${fmtFixed(MAIN.sd, 3)} ms`;
  const s = screenAt(view.proj);
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [LEFT, TITLE_Y, 0], text: `siatka ${fmtInt(NX)} × ${fmtInt(NY)} × ${fmtInt(NZ)} wokseli po ${fmtInt(VOXEL_M)} m`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'notka', pos: [LEFT, NOTE_Y, 0], text: note, style: 'muted', anchor: 'left' },
    { key: 'telebim', pos: [s[0], s[1] + 0.1, 0.5], text: 'telebim', style: 'muted', anchor: 'bottom' },
  ];
  actors.push({ kind: 'labels', id: 'arena-podpisy', items: labels });
  actors.push(...sumsActors({ sum: EX.sum, expected: EX.expected, spread: EX.spread, z: EX.z, opacity: inSums ? 1 : 0, ruler }));
  actors.push(...stripActors({ z: g.z, opacity: stripOp }));
  actors.push(...bhActors({ hits: RAW_HITS, passed: BH_COUNT, opacity: bhOp }));
  return pruneHidden(actors);
}

const keyImage = (c: C): ActorSpec[] => drawImage(c);

// ───────────────────────────── wzory ─────────────────────────────

const pLabel = (p: number): string => fmtPv(p);
const sumTerms = () =>
  EXAMPLE_VALUES.flatMap((v, i) => (i === 0 ? [term('woksel przy telebimie', v, 1, 'wybrany')] : ['+', term(`sąsiad ${fmtInt(i)}`, v, 1, 'sasiad')]));

const sumFormula = (): LiveFormula => formula(term('suma otoczenia', EX.sum, 1, 'wybrany'), sumTerms());
const expectedFormula = (): LiveFormula => formula(term('oczekiwana suma', EX.expected, 2, 'oczekiwana'), [term('średnia mapy', MEAN3, 3, 'srednia'), '×', term('liczba w otoczeniu', EX.k, 0)]);
const excessFormula = (): LiveFormula => formula(term('nadwyżka', Number((EX.sum - EX.expected).toFixed(2)), 2, 'wybrany'), [term('suma otoczenia', EX.sum, 1, 'wybrany'), '−', term('oczekiwana suma', Number(EX.expected.toFixed(2)), 2, 'oczekiwana')]);
const spreadFormula = (): LiveFormula => formula(term('rozrzut sumy', EX.spread, 2, 'wybrany'), [term('odchylenie mapy (przez liczbę wokseli)', SD3, 3), '×', term('czynnik z liczby w otoczeniu', FACTOR3, 3)]);
const giFormula = (): LiveFormula =>
  formula(term('Gi*', EX.z, 2, 'wybrany'), [term('nadwyżka', Number((EX.sum - EX.expected).toFixed(2)), 2, 'wybrany'), '/', term('rozrzut sumy', Number(EX.spread.toFixed(2)), 2, 'wybrany')]);

function thresholdFormula(rank: number): LiveFormula {
  return formula(term(`próg dla miejsca ${fmtInt(rank)}`, (rank * ALPHA) / CELLS, 4, 'prog'), [term('k', rank, 0), '×', term('poziom istotności', ALPHA, 2), '/', term('liczba wokseli', CELLS, 0)]);
}

const r2 = (x: number): number => Number(x.toFixed(2));
const HOOD_NAMES = { krawedz: 'wspólna krawędź', wierzcholek: 'wspólny wierzchołek' } as const;
/** Gi* woksela przy telebimie przy innych otoczeniach; wynik z pokazanych (zaokrąglonych) składników. */
const HOOD_VARIANTS = (['krawedz', 'wierzcholek'] as const).map((h) => {
  const info = hoodInfo(h);
  const g = giStar(VALUES, h);
  const excess = r2(g.sums[EXAMPLE] - g.mean * info.k[EXAMPLE]);
  const spread = r2(g.sd * info.f[EXAMPLE]);
  return { name: HOOD_NAMES[h], excess, spread, z: excess / spread, raw: litOf(g.z, 'brak').filter(Boolean).length };
});

const hoodOf = (v: number): { sum: number; k: number; mean: number } => ({ sum: MAIN.sums[v], k: INFO.k[v], mean: MAIN.sums[v] / INFO.k[v] });

// ───────────────────────────── predykcja: mapa z samego szumu ─────────────────────────────

export const PREDICT_NOISE = '8.H5-p-szum';
/** Nazwana pomyłka: „bez obszarów nie świeci żaden woksel” (0) i „tyle, ile w danych” (liczba z mapy kroków). */
export function noiseVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  const expected = CELLS * ALPHA;
  if (a < 1 || a >= RAW_COUNT) return 'daleko';
  const d = Math.abs(a - expected);
  if (d <= 1.2) return 'trafione';
  return d <= 2.5 ? 'blisko' : 'daleko';
}

const predictNoise: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NOISE,
  title: 'Mapa z samego szumu',
  prompt: `Wyobraź sobie mapę czasu klatki bez żadnego obszaru: ${fmtCount(CELLS, 'liczba losowa', 'liczby losowe', 'liczb losowych')} o tej samej średniej i tym samym rozrzucie co nasze dane, rozrzuconych między wokselami. Dla każdego woksela liczymy Gi* i wartość p. **Ile wokseli miałoby p < ${fmtNum(ALPHA)}?** (przeciętnie, na takiej mapie)`,
  input: { type: 'number', min: 0, max: CELLS, step: 1, format: (v) => fmtInt(v) },
  hints: [
    `Mapa jest losowa, ale próg p < ${fmtNum(ALPHA)} przekracza sam przypadek w każdym wokselu z osobna.`,
    `Próg ${fmtPct(ALPHA)} znaczy: w ${fmtPct(ALPHA)} map przypadek daje p poniżej progu — i to w każdym z ${fmtInt(CELLS)} wokseli.`,
    `${fmtInt(CELLS)} × ${fmtPct(ALPHA)} = ${fmtInt(CELLS)} × ${fmtNum(ALPHA)} = ${fmtNum(CELLS * ALPHA, 2)} ${plural(CELLS * ALPHA, 'woksel', 'woksele', 'wokseli', 'woksela')}.`,
  ],
  explanation: `Każdy woksel przekracza próg ${fmtPct(ALPHA)} w ${fmtPct(ALPHA)} map, więc przy ${fmtInt(CELLS)} wokselach wypada średnio ${fmtInt(CELLS)} × ${fmtNum(ALPHA)} = ${fmtNum(CELLS * ALPHA, 2)} świecących — na mapie bez żadnego obszaru. To średnia: raz mniej, raz więcej, a sąsiednie często świecą razem, bo ich otoczenia się nakładają.`,
  reveal: (answer, _state, env) => {
    const a = Number(answer);
    const verdict = noiseVerdict(a);
    const comment =
      a < 1
        ? `Zero to odpowiedź „przypadek nic nie świeci”. Ale próg ${fmtPct(ALPHA)} oznacza, że przypadek go przekracza w ${fmtPct(ALPHA)} wokseli — i tak w każdym z ${fmtInt(CELLS)}.`
        : a >= RAW_COUNT
          ? 'Tyle świeci na naszej mapie, a nie na mapie z samego szumu. Szum daje dużo mniej: tyle, ile wynika z progu i liczby wokseli.'
          : verdict === 'trafione'
            ? 'Dobre oko: szum daje świecące woksele, bo testujemy wiele miejsc naraz.'
            : 'Dobry kierunek — policz próg razy liczbę wokseli.';
    return { truthText: `nominalnie ${fmtNum(CELLS * ALPHA, 2)} (${fmtInt(CELLS)} × ${fmtPct(ALPHA)}); na mapach z szumu średnio ok. ${fmtFixed(noiseFor(env).meanRaw, 1)}`, verdict, comment };
  },
  samples: { correct: Math.round(CELLS * ALPHA), wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const boxText = (): string => {
  const b = voxelBox(EXAMPLE);
  return `x ${range(b.x[0], b.x[1])}, y ${range(b.y[0], b.y[1])}, z ${range(b.z[0], b.z[1])}`;
};
const fmtSum = (xs: readonly number[]): string => xs.map((v) => fmtFixed(v, 1)).join(' + ');

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i otoczenie jednego woksela',
    controls: ['rozsun'],
    what: () =>
      `Arena z lekcji (zob. 8.H4): ${wox(CELLS)} po ${fmtInt(VOXEL_M)} m, średnia mapy ${fmtFixed(MAIN.mean, 3)} ms, odchylenie ${fmtFixed(MAIN.sd, 3)} ms (liczone przez liczbę wokseli). Obrys pokazuje woksel przy telebimie (${boxText()}) i jego ${fmtCount(K - 1, 'sąsiada', 'sąsiadów', 'sąsiadów')} ze wspólną ścianą. Czasy klatki w otoczeniu: ${EXAMPLE_VALUES.map((v) => fmtFixed(v, 1)).join('; ')} ms. Suma otoczenia = ${fmtSum(EXAMPLE_VALUES)} = ${fmtFixed(EX.sum, 1)} ms. Gdyby cała Arena była przeciętna, otoczenie z ${fmtCount(EX.k, 'woksela', 'wokseli', 'wokseli')} dałoby oczekiwaną sumę = średnia mapy × liczba w otoczeniu = ${fmtFixed(MEAN3, 3)} × ${fmtInt(EX.k)} = ${fmtFixed(EX.expected, 2)} ms. Nadwyżka = ${fmtFixed(EX.sum, 1)} − ${fmtFixed(EX.expected, 2)} = ${fmtFixed(EX.sum - EX.expected, 2)} ms.`,
    why: `Pytamy, czy całe otoczenie jest wolniejsze, a nie pojedyncza sonda: sam szum jednej sondy to ok. ${fmtFixed(DEFAULT_MAP.noise, 1)} ms, więc jedna sonda to za mało. Sama nadwyżka też niewiele mówi: ta sama liczba milisekund jest dużym wynikiem przy małym rozrzucie i drobiazgiem przy dużym. W następnym kroku zmierzymy ją w jednostkach rozrzutu.`,
    formulas: () => [sumFormula(), expectedFormula(), excessFormula()],
    emphasize: () => ['wybrany', 'sasiad', 'oczekiwana', 'telebim'],
    caption: 'Obrys ciągły — woksel przy telebimie; przerywany — jego sąsiedzi. Pas dolny: suma otoczenia i suma oczekiwana.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara Gi*',
    controls: ['rozsun'],
    what: () =>
      `Czy nadwyżka ${fmtFixed(EX.sum - EX.expected, 2)} ms to dużo? Zależy od rozrzutu: tego, jak bardzo przypadkowa suma ${fmtInt(EX.k)} wokseli odbiega od oczekiwanej. Rozrzut sumy = odchylenie mapy × pierwiastek z ((liczba wokseli × liczba w otoczeniu − liczba w otoczeniu do kwadratu) / (liczba wokseli − 1)) = ${fmtFixed(SD3, 3)} × pierwiastek z ((${fmtInt(CELLS)} × ${fmtInt(EX.k)} − ${fmtInt(EX.k)} × ${fmtInt(EX.k)}) / ${fmtInt(CELLS - 1)}) = ${fmtFixed(SD3, 3)} × ${fmtFixed(FACTOR3, 3)} = ${fmtFixed(EX.spread, 2)} ms. [[Gi* Getisa–Orda]] (Getis–Ord Gi* statistic) = (suma otoczenia − oczekiwana suma) / rozrzut sumy = ${fmtFixed(EX.sum - EX.expected, 2)} / ${fmtFixed(EX.spread, 2)} = ${fmtFixed(EX.z, 2)}. To [[wynik z]] (z-score) otoczenia: nadwyżka ma ${fmtFixed(EX.z, 2)} rozrzutu sumy. Na osi kreski stoją co jeden rozrzut od oczekiwanej sumy.`,
    why: `Surowa suma zależy od tego, ile wokseli ma otoczenie: w narożniku ${fmtInt(K_MIN)}, w środku ${fmtInt(K_MAX)}. Gi* uwzględnia to w rozrzucie, więc każdy woksel można porównać z każdym jedną miarą. Od tego kroku każdy woksel ma w środku kulkę o średnicy rosnącej wraz z odległością Gi* od zera.`,
    formulas: () => [spreadFormula(), giFormula()],
    emphasize: () => ['wybrany', 'oczekiwana'],
    caption: 'Kulki: im dalej od zera leży Gi*, tym większa kulka; pomarańczowa przy dodatnim Gi*, niebieska przy ujemnym.',
  },
  {
    id: 'wszystkie',
    stage: 'swiat',
    title: 'Wszystkie woksele, wartość p bez poprawki',
    controls: ['szum', 'rozsun'],
    predict: predictNoise,
    what: () =>
      `To samo liczymy w każdym z ${fmtInt(CELLS)} wokseli. Bez efektu Gi* rozkłada się w kształcie dzwonu o środku 0 i rozrzucie 1, więc [[wartość p]] to pole obu ogonów dzwonu, czyli szansa, że przypadek da Gi* co najmniej tak odległe od zera (w którąkolwiek stronę): woksel przy telebimie ma Gi* = ${fmtFixed(EX.z, 2)}, p = ${pLabel(EX.p)}. ${shines(RAW_COUNT).replace('ś', 'Ś')} ${wox(RAW_COUNT)} z p < ${fmtNum(ALPHA)}: ${fmtInt(RAW_HOT)} pomarańczowych (otoczenie wolniejsze, [[gorący punkt]]) i ${fmtInt(RAW_COLD)} niebieskich (otoczenie szybsze). Pas dolny: Gi* wszystkich wokseli, linie przy p = ${fmtNum(ALPHA)}.`,
    why: `Próg ${fmtPct(ALPHA)} znaczy, że woksel bez efektu świeci w ${fmtPct(ALPHA)} map, a my testujemy ${places(CELLS)} naraz. Włącz przełącznik „mapa z samego szumu”: dane znikają, a w ich miejsce wchodzi mapa bez żadnego obszaru — i też coś świeci, a sąsiednie woksele często świecą razem, bo ich otoczenia się nakładają.`,
    formulas: () => [{ ...formula({ ...term('wartość p woksela przy telebimie', EX.p, 5, 'p'), text: pLabel(EX.p) }, [{ ...term('pole obu ogonów dzwonu dalej niż Gi*', EX.p, 5, 'ogon'), text: pLabel(EX.p) }]) }],
    emphasize: () => ['kropka', 'granica', 'wybrany'],
    caption: `Świecą kulki z p < ${fmtNum(ALPHA)}. Przełącznik „mapa z samego szumu” pokazuje mapę bez obszarów.`,
  },
  {
    id: 'poprawka',
    stage: 'swiat',
    title: 'Poprawka na wielokrotność',
    controls: ['rozsun'],
    what: () => {
      const last = MAIN_HITS[BH_COUNT - 1];
      const fail = MAIN_HITS[BH_COUNT];
      return `Testujemy ${places(CELLS)} naraz ([[problem wielokrotnych porównań]]), więc potrzebna jest poprawka. [[Procedura Benjaminiego–Hochberga]] pilnuje [[odsetek fałszywych odkryć|odsetka fałszywych odkryć]] (${fmtPct(ALPHA)}): sortujemy wartości p od najmniejszej i k-tą porównujemy z progiem k × ${fmtNum(ALPHA)} / ${fmtInt(CELLS)}; ogłaszamy wszystko do największego k, które przechodzi. Miejsce ${fmtInt(last.rank)}: p = ${pLabel(last.p)} ≤ ${fmtInt(last.rank)} × ${fmtNum(ALPHA)} / ${fmtInt(CELLS)} = ${fmtFixed(last.threshold, 4)}, przechodzi. Miejsce ${fmtInt(fail.rank)}: p = ${pLabel(fail.p)} > ${fmtInt(fail.rank)} × ${fmtNum(ALPHA)} / ${fmtInt(CELLS)} = ${fmtFixed(fail.threshold, 4)}, odpada, i żadne dalsze nie przechodzi. Zostaje ${fmtInt(BH_COUNT)}: ${fmtInt(BH_HOT)} gorące i ${fmtInt(BH_COLD)} [[zimny punkt|zimne punkty]] (cold spot) — woksele, w których otoczenie jest istotnie szybsze, niż dałby przypadek. ${restOf(RAW_COUNT - BH_COUNT, 'gasną', 'gaśnie')}. Dla porównania [[poprawka Bonferroniego]] (próg ${fmtNum(ALPHA)} / ${fmtInt(CELLS)} = ${fmtFixed(ALPHA / CELLS, 5)} dla każdego miejsca) przepuszcza ${fmtInt(BONF_COUNT)}.`;
    },
    why: `Na mapie bez żadnych obszarów sam szum zapala średnio ok. ${wox(Math.round(CELLS * ALPHA))}, więc nie wiemy, ile z naszych ${fmtInt(RAW_COUNT)} to fałszywe alarmy. Poprawka daje listę, na której średnio najwyżej ${fmtPct(ALPHA)} miejsc to fałszywe odkrycia — i tylko takie warto gonić z budżetem.`,
    formulas: () => [thresholdFormula(BH_COUNT), thresholdFormula(BH_COUNT + 1)],
    animate: {
      duration: 3,
      lead: 'Sortujemy wartości p i sprawdzamy kolejne progi — część świecących wokseli zgaśnie.',
      frame: (prev, _next, t) => drawImage(prev, { fade: ease(t), noise: false }),
    },
    emphasize: () => ['przechodzi', 'prog', 'gorace', 'zimne', 'punkt'],
    caption: 'Pas dolny: k-te najmniejsze p kontra próg Benjaminiego–Hochberga. Po poprawce świecą tylko woksele, które przeszły.',
  },
  {
    id: 'tasowanie',
    stage: 'symulacja',
    title: 'Sprawdzian dzwonu: tasowanie',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Tasowanie jeszcze nie ruszyło.';
      const n = sim.values.length;
      const z = fmtFixed(EX.z, 2);
      const far =
        sim.extreme === 0
          ? `żadne tasowanie nie dało Gi* tak dalekiego od zera jak nasze ${z}`
          : `${fmtCount(sim.extreme, 'tasowanie', 'tasowania', 'tasowań')} ${verbFor(sim.extreme, 'dało', 'dały', 'dało')} Gi* co najmniej tak dalekie od zera jak nasze ${z}`;
      return `Sprawdzamy dzwon na naszych danych. [[Tasowanie]] (shuffle): wartości losowo przestawiamy między wokselami, sąsiedztwo zostaje, i liczymy Gi* woksela przy telebimie od nowa — ${fmtInt(n)} razy. Histogram leży pod dzwonem. W tym losowaniu ${far}. Wartość p z tasowań = (skrajne + 1) / (tasowania + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(n + 1)} = ${fmtFixed(sim.pValue, 4)}. Mniej niż 1 / ${fmtInt(n + 1)} = ${fmtFixed(1 / (n + 1), 4)} tasowania pokazać nie mogą, a dzwon daje p = ${pLabel(EX.p)}.`;
    },
    why: 'Tasowanie nie zakłada dzwonu: pokazuje wprost, jakie Gi* daje przypadkowe ułożenie tych samych liczb na tej samej siatce. Tu obie drogi zgadzają się, bo wartości są ciągłe, a otoczenie ma kilka wokseli; przy rzadkich zdarzeniach dzwon przestaje pasować (zadanie 3).',
    formulas: (c) => (c.sim ? [formula(term('wartość p z tasowań', c.sim.pValue, 4, 'symulacja'), [term('(tasowania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(tasowania + 1)', c.sim.values.length + 1, 0)])] : []),
    emphasize: () => ['symulacja', 'wynik', 'p'],
    caption: 'Dolny pas — Gi* woksela przy telebimie z tasowań pod dzwonem; kreska — nasz wynik.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    what: () =>
      `Karta wymienia, kiedy wynikowi wierzyć: ${ASSUMPTIONS.map((a, i) => `(${'abcd'[i]}) ${a.text}`).join(' ')} Inne otoczenia na tych danych: ${HOOD_VARIANTS.map((v) => `${v.name} — Gi* woksela przy telebimie ${fmtFixed(v.z, 2)}, ${wox(v.raw)} z p < ${fmtNum(ALPHA)}`).join('; ')} (wspólna ściana: ${fmtFixed(EX.z, 2)} i ${fmtInt(RAW_COUNT)}). Wniosek dla telebimu ten sam, ale lista „istotnych” bez poprawki rośnie, więc wybór otoczenia po obejrzeniu wyników byłby kolejną okazją do znalezienia wyniku.`,
    why: 'Gi* wskazuje miejsca, ale tylko tak dobrze, jak dobra jest mapa: gdy któreś założenie pęka, świecące woksele mogą nie znaczyć żadnego problemu miejsca.',
    formulas: () => HOOD_VARIANTS.map((v) => formula(term(`Gi* woksela przy telebimie, otoczenie: ${v.name}`, v.z, 2), [term('nadwyżka', v.excess, 2), '/', term('rozrzut sumy', v.spread, 2)])),
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: () => {
      const h = hoodOf(HOT[0]);
      const cd = hoodOf(COLD[0]);
      return `Gorące: otoczenie woksela przy telebimie ma średnio ${fmtFixed(h.sum, 1)} / ${fmtInt(h.k)} = ${fmtFixed(h.mean, 2)} ms, czyli ${fmtFixed(h.mean, 2)} − ${fmtFixed(MEAN3, 3)} = ${fmtFixed(h.mean - MEAN3, 2)} ms wolniej od średniej mapy. Razem z sąsiednim wokselem to ${fmtCount(HOT.length, 'woksel', 'woksele', 'wokseli')} w dolnej warstwie przy telebimie (${where(HOT)}). Zimne: najsilniejszy zimny woksel ma otoczenie średnio ${fmtFixed(cd.sum, 1)} / ${fmtInt(cd.k)} = ${fmtFixed(cd.mean, 2)} ms, czyli ${fmtFixed(MEAN3, 3)} − ${fmtFixed(cd.mean, 2)} = ${fmtFixed(MEAN3 - cd.mean, 2)} ms szybciej od średniej; ${fmtCount(COLD.length, 'woksel', 'woksele', 'wokseli')} w górnej warstwie przy zachodniej ścianie (${where(COLD)}).`;
    },
    why: 'Gi* i wartość p mówią, czy odstępstwo jest pewne, a nie ile milisekund daje do wygrania. Budżet liczy się w milisekundach: o tyle klatka w otoczeniu różni się od średniej.',
    formulas: () => {
      const h = hoodOf(HOT[0]);
      return [formula(term('średnia otoczenia woksela przy telebimie', h.mean, 2, 'wybrany'), [term('suma otoczenia', h.sum, 1), '/', term('liczba w otoczeniu', h.k, 0)]), formula(term('o ile wolniej od średniej mapy', h.mean - MEAN3, 2, 'efekt'), [term('średnia otoczenia', Number(h.mean.toFixed(2)), 2), '−', term('średnia mapy', MEAN3, 3, 'srednia')])];
    },
    emphasize: () => ['gorace', 'zimne'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    controls: ['rozsun'],
    what: () =>
      `Budżet na ${fmtCount(BH_HOT, 'miejsce', 'miejsca', 'miejsc')}: ${fmtCount(HOT.length, 'woksel', 'woksele', 'wokseli')} przy telebimie (${where(HOT)}), bo tam spowolnienie przeszło poprawkę na ${tests(CELLS)}. Zimny róg jest szybszy od średniej, więc nic tam nie trzeba naprawiać. ${restOf(RAW_COUNT - BH_COUNT, `z p < ${fmtNum(ALPHA)} nie przeszły poprawki`, `z p < ${fmtNum(ALPHA)} nie przeszło poprawki`)}: przy ${fmtInt(CELLS)} testach sam szum daje średnio ok. ${BASE_P} takiego woksela, więc nie wiemy, które z nich są prawdziwe, a sąsiednie świecące to jedno odkrycie, nie kilka. [[I Morana]] z lekcji (zob. 8.H4) mówił, że obszary są; Gi* pokazuje, gdzie.`,
    why: 'Lista po poprawce jest krótka, ale uczciwa: budżet idzie tam, gdzie fałszywy alarm jest najmniej prawdopodobny. Resztę można sprawdzić dłuższym pomiarem.',
    formulas: () => [formula(term('woksele po poprawce', BH_COUNT, 0, 'przechodzi'), [term(`woksele z p < ${fmtNum(ALPHA)} bez poprawki`, RAW_COUNT, 0), '−', term('odpadło przy poprawce', RAW_COUNT - BH_COUNT, 0)])],
    emphasize: () => ['gorace', 'zimne'],
  },
];

/** Założenia karty (do kroku „Założenia”, wiersza karty i ściągi). */
const ASSUMPTIONS: Assumption[] = [
  { short: 'wartości porównywalne', text: 'wartości w wokselach są porównywalne — gdy mapa to liczby zdarzeń, wysoki wynik daje sam większy ruch (pułapka 2);' },
  { short: 'dzwon pasuje', text: 'przybliżenie dzwonem działa przy wartościach ciągłych albo dużych liczbach, przy rzadkich zdarzeniach nie (zadanie 3);' },
  { short: 'otoczenie z góry', text: 'otoczenie ustalone z góry, przed obejrzeniem mapy;' },
  { short: 'sąsiednie zależne', text: 'sąsiednie Gi* są zależne, bo otoczenia się nakładają, więc plama kilku świecących wokseli to jedno odkrycie, nie kilka.' },
];

const hotText = (c: C): string => `Gi* = ${fmtFixed(c.result.statistic, 2)}`;

export default buildTestCard<Data>({
  id: '8.H5',
  title: 'Gdzie dokładnie Arena zwalnia, a gdzie przyspiesza?',
  cardName: 'Gi* Getisa–Orda',
  level: 'pogłębienie',
  requires: ['8.H4'],
  defaultSeed: DEFAULT_SEED_H5,
  question: () =>
    `Z lekcji (zob. 8.H4) wiemy, że w ${fmtInt(CELLS)} wokselach Areny (${dims()} m) wolne klatki mają wolnych sąsiadów ([[I Morana]] ${fmtFixed(moranI(VALUES), 2)}). Grafik dostał budżet na optymalizację ${fmtInt(BH_HOT)} miejsc i pyta: **które** woksele są istotnie wolniejsze („gorące”), a które istotnie szybsze („zimne”) — tak, żeby nie gonić przypadkowych plam? Zwykłe testowanie każdego woksela osobno daje ${fmtInt(RAW_COUNT)} „istotnych” miejsc z ${fmtInt(CELLS)}.`,
  data: () => ({ values: [...VALUES] }),
  test: (d) => giTest(d.values, neighborList('sciana'), EXAMPLE),
  card: {
    pytanie: 'które woksele?',
    dane: () => `${fmtCount(CELLS, 'woksel', 'woksele', 'wokseli')} Areny`,
    miara: (c) => hotText(c),
    p: (c) => `p = ${pLabel(c.result.pValue)}`,
    symulacja: (c) => (c.sim ? `p = ${fmtFixed(c.sim.pValue, 4)}` : '…'),
    efekt: () => `${fmtSigned(hoodOf(HOT[0]).mean - MEAN3, 2)} ms`,
  },
  nullDist: { ...normalNull({ axisTitle: 'Gi* (wynik z)', statLabel: 'Gi*', domain: [-4.5, 4.5] }), showFrom: 'tasowanie', digits: 2 },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie wartości między wokselami',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleGi(d.values)),
    axis: 'null',
    lead: 'Tasujemy wartości między wokselami i liczymy Gi* woksela przy telebimie od nowa — patrz, jak rośnie histogram.',
    unit: ['tasowanie', 'tasowania', 'tasowań'],
  },
  assumptions: ASSUMPTIONS,
  params: [
    { id: 'rozsun', label: 'rozsuń warstwy', kind: 'toggle', default: false, help: 'Podnosi kolejne warstwy wysokości, żeby było widać każdą z osobna; tylko dla czytelności.' },
    { id: 'szum', label: 'mapa z samego szumu', kind: 'toggle', default: false, help: 'Zamiast naszych danych pokazuje mapę bez żadnego obszaru: losowe wartości o tej samej średniej i rozrzucie.' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('tasowanie') ? 'Lewa kolumna — Arena z kulkami Gi*; dolny pas — świat bez efektu.' : 'Lewa kolumna — Arena w rzucie z ukosa.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
