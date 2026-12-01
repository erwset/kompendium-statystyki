/**
 * Lekcja 2.14 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dwa wskaźniki ze świata Stacji:
 *   - spokojny: czas klatki Areny (średni sprzęt) — mediana z src/world (`zoneFrameMs('arena', 1)` = 20 ms),
 *     rozrzut logarytmów 0,25, ten sam rozkład co w lekcji 2.11 (`logNormalDist`);
 *   - ciężki ogon: czas przestoju (zawieszenia gry) w sekundach — przestój trwa co najmniej 0,2 s, a szansa
 *     przestoju dłuższego niż x maleje jak (0,2 / x)^wykładnik (`paretoDist`; nazwa kształtu dopiero w 3.13).
 * Świat nie ma generatora przestojów (życzenie w raporcie), więc losujemy je z `paretoDist` z src/stats.
 *
 * Każdy „świat” to osobny potomek strumienia (`env.rng(S).fork()`). Losujemy raz i zapisujemy tylko
 * statystyki bieżące w ok. 200 punktach osi „liczba pomiarów” (skala logarytmiczna), nie surowe pomiary.
 * Przestoje dla kilku wykładników liczymy z TYCH SAMYCH liczb losowych u: x = 0,2 × u^(−1 / wykładnik)
 * (ten sam przepis co `paretoDist(…).sample`), więc „ten sam świat z cięższym ogonem” ma skoki w tych samych miejscach.
 */
import type { Env } from '../../engine/types';
import { logNormalDist, normalQuantile, paretoDist } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { zoneFrameMs } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Mediana czasu klatki w Arenie na średnim sprzęcie (ms) — ze świata Stacji. */
export const MEDIAN_MS = zoneFrameMs('arena', 1);
/** Rozrzut logarytmów czasu klatki (jak w lekcji 2.11). */
export const LOG_SD = 0.25;
export const FRAME_DIST = logNormalDist(Math.log(MEDIAN_MS), LOG_SD);
/** Wartość oczekiwana czasu klatki: ok. 20,63 ms. */
export const FRAME_MEAN = FRAME_DIST.mean;

/** Najkrótszy przestój (s). */
export const STALL_MIN_S = 0.2;
/** Wykładnik ogona przestojów w krokach 2–4 i 6. */
export const ALPHA = 1.2;
/** Wykładnik z kroku 5: przy 1 lub mniej wartość oczekiwana nie istnieje. */
export const ALPHA_HEAVY = 0.9;
/** Lżejszy ogon z piaskownicy (i ze ściągi). */
export const ALPHA_LIGHT = 1.5;
/** Zakres suwaka wykładnika w piaskownicy. */
export const ALPHA_RANGE: [number, number] = [0.8, 3];

export const stallDist = (alpha: number) => paretoDist(alpha, STALL_MIN_S);
/** Wartość oczekiwana czasu przestoju (Infinity, gdy wykładnik ≤ 1). */
export const stallMean = (alpha: number): number => stallDist(alpha).mean;
/** Prawdziwa mediana czasu przestoju: połowa przestojów jest krótsza. */
export const stallMedian = (alpha: number): number => stallDist(alpha).quantile(0.5);
export const STALL_MEAN = stallMean(ALPHA);
export const STALL_MEDIAN = stallMedian(ALPHA);

/** Przykładowe długości przestoju (s) w zdaniu o ogonie (krok 2). */
export const TAIL_EXAMPLES: readonly [number, number] = [2, 20];
/** Szansa przestoju dłuższego niż x: (najkrótszy / x) do potęgi wykładnik. */
export const tailProb = (x: number, alpha = ALPHA): number => Math.pow(STALL_MIN_S / Math.max(x, STALL_MIN_S), alpha);
/** Porównanie tempa zwężania lejków: ile razy więcej pomiarów. */
export const N_FACTOR = 100;
/** O ile węższy robi się lejek przy N_FACTOR razy więcej pomiarów: przestoje — N_FACTOR^(1 − 1 / wykładnik), klatki — √N_FACTOR. */
export const NARROW_STALLS = Math.pow(N_FACTOR, 1 - 1 / ALPHA);
export const NARROW_FRAMES = Math.sqrt(N_FACTOR);

/** Część najdłuższych przestojów wyrzucana przy „ucięciu”. */
export const TRIM = 0.001;
/**
 * Średnia z przestojów po wyrzuceniu górnej części p (rachunek, bez losowania). Przestoje poniżej progu
 * q = najkrótszy × p^(−1 / wykładnik) dają w sumie (na jeden przestój) wykładnik × najkrótszy / (wykładnik − 1) ×
 * (1 − p^((wykładnik − 1) / wykładnik)); dzielimy przez 1 − p. Przy 1,2 i 0,1%: ok. 0,821 s. Istnieje także
 * dla wykładnika ≤ 1 (przy 1: najkrótszy × ln(1 / p)).
 */
export function trimmedTruth(alpha: number, p = TRIM): number {
  const part = Math.abs(alpha - 1) < 1e-9 ? STALL_MIN_S * Math.log(1 / p) : ((alpha * STALL_MIN_S) / (alpha - 1)) * (1 - Math.pow(p, (alpha - 1) / alpha));
  return part / (1 - p);
}
/** To samo dla czasu klatki: wartość oczekiwana × Φ(z − rozrzut) / (1 − p), z — kwantyl 1 − p rozkładu normalnego. */
export const FRAME_TRIMMED = (FRAME_MEAN * normalCdf(normalQuantile(1 - TRIM) - LOG_SD)) / (1 - TRIM);

// ───────────────────────────── przebieg ─────────────────────────────

export const WORLDS = 20;
export const N_MIN = 10;
export const N_MAX = 100_000;
/** Pas wokół prawdziwej wartości: ±10%. */
export const BAND = 0.1;
/** Skok: jeden pomiar podniósł średnią bieżącą o więcej niż 5%… */
export const JUMP = 0.05;
/** …liczony od tylu pomiarów (wcześniej prawie każdy długi przestój tak działa). */
export const JUMP_FROM = 100;
/** Liczba pomiarów w zadaniu-predykcji i w rachunku referencyjnym „po 10 000”. */
export const N_TASK = 10_000;

/** Wartości suwaka „liczba pomiarów” (skala logarytmiczna). */
export const N_VALUES: readonly number[] = [10, 30, 100, 300, 1000, 3000, 10_000, 30_000, 100_000];

/** Punkty osi „liczba pomiarów”, w których zapisujemy statystyki bieżące: ok. 200 na skali log + N_VALUES. */
export const POINTS: readonly number[] = (() => {
  const set = new Set<number>(N_VALUES);
  const steps = 100;
  for (let k = 0; k <= steps; k++) set.add(Math.round(N_MIN * Math.pow(N_MAX / N_MIN, k / steps)));
  return [...set].sort((a, b) => a - b);
})();
/** Indeks punktu dla liczby pomiarów n (n z N_VALUES albo dowolne — pierwszy punkt ≥ n). */
export function pointIndex(n: number): number {
  const i = POINTS.findIndex((p) => p >= n);
  return i < 0 ? POINTS.length - 1 : i;
}

/**
 * Rachunek referencyjny (numpy, przestoje o wykładniku 1,2): 4 000 światów po 100 000 i 20 000 światów
 * po 10 000 (skrypt opisany w ściądze; test sprawdza zgodność na kilkuset światach z lekcji).
 */
export const REF = {
  worlds: 4000,
  inBand: 0.39,
  below: 0.83,
  /** Średnie po 100 000: kwantyle na poziomie qLevel i 1 − qLevel (zakres 5–95%). */
  qLevel: 0.05,
  q05: 0.99,
  q95: 1.46,
  shareMedian: 0.037,
  worlds10k: 20_000,
  inBand10k: 0.22,
  below10k: 0.83,
  /** Wykładnik 1,5, po 10 000 (2 000 światów): w pasie ok. 94%. */
  inBandLight10k: 0.94,
};

/** Strumienie losowości. */
export const STREAM_FRAMES = 1;
export const STREAM_STALLS = 2;
export const STREAM_SB_FRAMES = 3;
export const STREAM_SB_STALLS = 4;
export const STREAM_TRAPS = 5;
export const STREAM_TASKS = 6;

export const STEP_ORDER = ['spokojna', 'ogon', 'udzial', 'zaniza', 'bez-sredniej', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── statystyki bieżące ─────────────────────────────

/** Kopiec na tablicy typowanej: najmniejszy na wierzchu (wartości ujemne dają kopiec „największy na wierzchu”). */
class Heap {
  private a: Float64Array;
  size = 0;
  constructor(cap: number, private sign: 1 | -1) {
    this.a = new Float64Array(Math.max(1, cap));
  }
  peek(): number {
    return this.sign * this.a[0];
  }
  push(x: number): void {
    const a = this.a;
    let i = this.size++;
    const v = this.sign * x;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= v) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const v = a[--this.size];
    let i = 0;
    const n = this.size;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && a[c + 1] < a[c]) c++;
      if (a[c] >= v) break;
      a[i] = a[c];
      i = c;
    }
    a[i] = v;
    return this.sign * top;
  }
}

export type RunStat = 'srednia' | 'mediana' | 'ucieta';

/**
 * Podział „górne k pomiarów / reszta” utrzymywany po każdym pomiarze (dwa kopce):
 * mediana — górna połowa; średnia ucięta — górne 0,1% (część całkowita z n × 0,001).
 */
class Split {
  private top: Heap;
  private rest: Heap;
  sumTop = 0;
  constructor(cap: number, private topSize: (n: number) => number) {
    this.top = new Heap(cap, 1);
    this.rest = new Heap(cap, -1);
  }
  push(x: number, n: number): void {
    if (this.top.size > 0 && x > this.top.peek()) {
      const out = this.top.pop();
      this.sumTop += x - out;
      this.top.push(x);
      this.rest.push(out);
    } else this.rest.push(x);
    const k = this.topSize(n);
    while (this.top.size < k) {
      const v = this.rest.pop();
      this.top.push(v);
      this.sumTop += v;
    }
  }
  median(n: number): number {
    return n % 2 === 1 ? this.rest.peek() : (this.rest.peek() + this.top.peek()) / 2;
  }
  trimmedMean(total: number, n: number): number {
    return (total - this.sumTop) / (n - this.top.size);
  }
}

/** Statystyki jednego świata zapisane w punktach POINTS (do n pomiarów). */
export interface WorldLine {
  /** Średnia bieżąca (albo mediana / średnia ucięta — zależnie od `stat`) w kolejnych punktach. */
  run: Float64Array;
  /** Największy pomiar do danego punktu. */
  max: Float64Array;
  /** Suma pomiarów do danego punktu. */
  sum: Float64Array;
  /** Indeksy punktów, tuż przed którymi jeden pomiar podniósł średnią bieżącą o ponad 5% (od JUMP_FROM pomiarów). */
  jumps: number[];
}

class Tracker {
  private total = 0;
  private best = 0;
  private n = 0;
  private p = 0;
  private split: Split | null;
  readonly line: WorldLine;
  constructor(private points: number, private stat: RunStat, cap: number) {
    this.line = { run: new Float64Array(points), max: new Float64Array(points), sum: new Float64Array(points), jumps: [] };
    this.split = stat === 'mediana' ? new Split(cap, (n) => Math.floor(n / 2)) : stat === 'ucieta' ? new Split(cap, (n) => Math.floor(n * TRIM + 1e-9)) : null;
  }
  push(x: number): void {
    const prev = this.n > 0 ? this.total / this.n : 0;
    this.total += x;
    this.n += 1;
    if (x > this.best) this.best = x;
    if (this.n >= JUMP_FROM && this.total / this.n > prev * (1 + JUMP)) {
      const j = this.jumpPoint();
      if (this.line.jumps[this.line.jumps.length - 1] !== j) this.line.jumps.push(j);
    }
    this.split?.push(x, this.n);
    if (this.p < this.points && this.n === POINTS[this.p]) {
      const L = this.line;
      L.sum[this.p] = this.total;
      L.max[this.p] = this.best;
      L.run[this.p] = this.stat === 'mediana' ? this.split!.median(this.n) : this.stat === 'ucieta' ? this.split!.trimmedMean(this.total, this.n) : this.total / this.n;
      this.p += 1;
    }
  }
  /** Pierwszy punkt POINTS ≥ bieżące n — tam rysujemy kropkę skoku. */
  private jumpPoint(): number {
    let j = this.p;
    while (j < POINTS.length - 1 && POINTS[j] < this.n) j++;
    return j;
  }
}

/** Liczba punktów POINTS do n włącznie. */
export const pointsUpTo = (n: number): number => POINTS.filter((p) => p <= n).length;

export interface WorldSet {
  stat: RunStat;
  n: number;
  lines: WorldLine[];
}

/** Pamięć podręczna symulacji: ten sam (ziarno, strumień, ustawienia) → ten sam wynik bez liczenia od nowa. */
const cache = new Map<string, WorldSet[]>();
function memo(key: string, make: () => WorldSet[]): WorldSet[] {
  const hit = cache.get(key);
  if (hit) return hit;
  const v = make();
  cache.set(key, v);
  if (cache.size > 64) cache.delete(cache.keys().next().value as string);
  return v;
}

/** Czasy klatki (ms): `worlds` światów po n klatek. */
export function simulateFrames(env: Env, stream: number, n: number, worlds: number, stat: RunStat = 'srednia'): WorldSet {
  return memo(`k|${env.seed}|${stream}|${n}|${worlds}|${stat}`, () => {
    const root = env.rng(stream);
    const pts = pointsUpTo(n);
    const lines: WorldLine[] = [];
    const mu = Math.log(MEDIAN_MS);
    for (let w = 0; w < worlds; w++) {
      const r: Rng = root.fork();
      const t = new Tracker(pts, stat, stat === 'srednia' ? 1 : n);
      for (let i = 0; i < n; i++) t.push(Math.exp(r.normal(mu, LOG_SD)));
      lines.push(t.line);
    }
    return [{ stat, n, lines }];
  })[0];
}

/**
 * Liczba z [0, 1) z 53 bitów (dwie liczby generatora), jak `random()` w numpy. `rng.float()` ma tylko 32 bity:
 * wtedy 1 − u ≥ 2^−32 i najdłuższy możliwy przestój to ok. 2 × 10^7 s, a przy wykładniku 1,2 ogon powyżej
 * tej granicy niesie ok. 2,5% wartości oczekiwanej — średnie z symulacji byłyby wyraźnie zaniżone.
 */
export function u53(r: Rng): number {
  return ((r.next() >>> 5) * 67108864 + (r.next() >>> 6)) / 9007199254740992;
}

/** Jeden wariant symulacji przestojów: wykładnik ogona i statystyka bieżąca. */
export type StallVariant = readonly [alpha: number, stat: RunStat];

/**
 * Czasy przestoju (s) dla kilku wariantów naraz, z tych samych liczb losowych:
 * x = najkrótszy przestój × (1 − u)^(−1 / wykładnik) — przepis `paretoDist(…).sample`, ale u ma 53 bity (`u53`).
 * Wynik: jeden zestaw światów na wariant, w kolejności `variants`.
 */
/**
 * Wylosowane log(1 − u) dla (ziarno, strumień, liczba pomiarów, liczba światów). Przy zmianie wykładnika albo
 * statystyki (piaskownica, pułapka 2) nie losujemy od nowa, tylko przeliczamy te same liczby. Trzymamy najwyżej
 * trzy zestawy (kroki, piaskownica, zadanie), każdy do 2 mln liczb (16 MB).
 */
const drawCache = new Map<string, Float64Array[]>();
function stallDraws(env: Env, stream: number, n: number, worlds: number): Float64Array[] {
  const key = `${env.seed}|${stream}|${n}|${worlds}`;
  const hit = drawCache.get(key);
  if (hit) {
    drawCache.delete(key);
    drawCache.set(key, hit);
    return hit;
  }
  const root = env.rng(stream);
  const out: Float64Array[] = [];
  for (let w = 0; w < worlds; w++) {
    const r: Rng = root.fork();
    const a = new Float64Array(n);
    for (let i = 0; i < n; i++) a[i] = Math.log(1 - u53(r));
    out.push(a);
  }
  drawCache.set(key, out);
  if (drawCache.size > 3) drawCache.delete(drawCache.keys().next().value as string);
  return out;
}

export function simulateStalls(env: Env, stream: number, n: number, worlds: number, variants: readonly StallVariant[]): WorldSet[] {
  return memo(`p|${env.seed}|${stream}|${n}|${worlds}|${variants.map((v) => v.join(':')).join(',')}`, () => {
    const draws = stallDraws(env, stream, n, worlds);
    const pts = pointsUpTo(n);
    const sets: WorldSet[] = variants.map(([, stat]) => ({ stat, n, lines: [] }));
    const alphas = [...new Set(variants.map(([a]) => a))];
    const inv = alphas.map((a) => -1 / a);
    const which = variants.map(([a]) => alphas.indexOf(a));
    const xs = new Float64Array(alphas.length);
    for (let w = 0; w < worlds; w++) {
      const d = draws[w];
      const ts = variants.map(([, stat]) => new Tracker(pts, stat, stat === 'srednia' ? 1 : n));
      for (let i = 0; i < n; i++) {
        const lu = d[i];
        for (let k = 0; k < alphas.length; k++) xs[k] = STALL_MIN_S * Math.exp(lu * inv[k]);
        for (let k = 0; k < ts.length; k++) ts[k].push(xs[which[k]]);
      }
      ts.forEach((t, k) => sets[k].lines.push(t.line));
    }
    return sets;
  });
}

/** Warianty liczone w krokach (pułapka 1 pokazuje te same światy). */
export const LESSON_VARIANTS: readonly StallVariant[] = [
  [ALPHA, 'srednia'],
  [ALPHA_HEAVY, 'srednia'],
  [ALPHA, 'mediana'],
];
/** Przestoje kroków: średnia przy 1,2; średnia przy 0,9; mediana przy 1,2. */
export function lessonStalls(env: Env): { mean: WorldSet; heavy: WorldSet; median: WorldSet } {
  const [mean, heavy, median] = simulateStalls(env, STREAM_STALLS, N_MAX, WORLDS, LESSON_VARIANTS);
  return { mean, heavy, median };
}
/** Pułapka 2: te same światy, średnia zwykła i po ucięciu górnego 0,1% (osobny przebieg — liczony tylko na żądanie). */
export function trimmedStalls(env: Env): { mean: WorldSet; trimmed: WorldSet } {
  const [mean, trimmed] = simulateStalls(env, STREAM_STALLS, N_MAX, WORLDS, [
    [ALPHA, 'srednia'],
    [ALPHA, 'ucieta'],
  ]);
  return { mean, trimmed };
}
export const lessonFrames = (env: Env): WorldSet => simulateFrames(env, STREAM_FRAMES, N_MAX, WORLDS);

// ───────────────────────────── odczyty z linii ─────────────────────────────

/**
 * Świat w stanie lekcji — tylko linia statystyki i liczby końcowe (stan kopiowany i porównywany w testach
 * po każdym kroku, więc trzymamy w nim tyle, ile trzeba do obrazu i tekstów).
 */
export interface SlimLine {
  run: Float64Array;
  /** Największy pomiar i suma wszystkich pomiarów (po ostatnim punkcie). */
  max: number;
  sum: number;
  jumps: number[];
}
export interface SlimSet {
  lines: SlimLine[];
}
export const slim = (set: WorldSet): SlimSet => ({
  lines: set.lines.map((L) => ({ run: L.run, max: L.max[L.max.length - 1], sum: L.sum[L.sum.length - 1], jumps: L.jumps })),
});

/** Cokolwiek z linią statystyki w punktach POINTS. */
export type RunSet = { lines: ReadonlyArray<{ run: Float64Array }> };

/** Wartość statystyki świata po n pomiarach (n z POINTS). */
export const runAt = (L: { run: Float64Array }, n: number): number => L.run[pointIndex(n)];
/** Udział największego pomiaru w sumie po n pomiarach. */
export const shareAt = (L: WorldLine, n: number): number => L.max[pointIndex(n)] / L.sum[pointIndex(n)];

/** Ile światów kończy (po n pomiarach) w pasie ±10% wokół `truth`. Porównanie na ilorazach. */
export function countInBand(set: RunSet, n: number, truth: number): number {
  return set.lines.filter((L) => Math.abs(runAt(L, n) / truth - 1) <= BAND).length;
}
/** Ile światów kończy (po n pomiarach) poniżej `truth`. */
export function countBelow(set: RunSet, n: number, truth: number): number {
  return set.lines.filter((L) => runAt(L, n) < truth).length;
}

/**
 * Świat „typowy”: ten, którego udział największego pomiaru w sumie jest medianą wśród światów
 * (przy parzystej liczbie — niższy z dwóch środkowych). Pokazujemy przypadek typowy, nie pierwszy z brzegu.
 */
export function typicalIndex(shares: readonly number[]): number {
  const order = shares.map((s, i) => ({ i, s })).sort((a, b) => a.s - b.s || a.i - b.i);
  return order[Math.floor((order.length - 1) / 2)].i;
}
export const typicalWorld = (set: WorldSet, n: number): number => typicalIndex(set.lines.map((L) => shareAt(L, n)));

/** Najmniejsza i największa wartość statystyki wśród światów po n pomiarach. */
export function spreadAt(set: RunSet, n: number): [number, number] {
  const v = set.lines.map((L) => runAt(L, n));
  return [Math.min(...v), Math.max(...v)];
}

/** Zaokrąglenie do d miejsc (połówki od zera) — liczby pokazywane i liczone dalej z tego, co widać. */
export function roundTo(x: number, d: number): number {
  const s = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * s * (1 + Number.EPSILON))) / s;
}
