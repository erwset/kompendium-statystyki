/**
 * Wartości skrajne (lekcja 14.17 „Najgorsze przypadki"): maksima z bloków i rozkład GEV,
 * przekroczenia progu i uogólniony rozkład Pareto (GPD), skrajne kwantyle (np. p99,9) i poziomy zwrotu
 * („raz na 10 000 klatek") z przedziałami — z profilu wiarygodności albo z bootstrapu.
 *
 * Pomysł w jednym zdaniu: środek danych nie mówi nic o ogonie, więc bierzemy TYLKO największe wartości
 * (maksimum każdego bloku albo wszystko ponad progiem) i dopasowujemy do nich rozkład, który teoria
 * przewiduje dla ogonów — dzięki temu można ostrożnie wyjść poza zakres danych.
 *
 * Czyste funkcje: bez DOM, bez Math.random — losowość tylko z przekazanego Rng. Funkcje nie zmieniają wejścia.
 * Wartości wzorcowe: scipy.stats.genextreme, scipy.stats.genpareto, scipy.optimize
 * (tests/fixtures/generate_missing.py → tests/fixtures/missing.json, sekcja "extremes").
 */

/*
 * SPIS FUNKCJI
 *
 * Rozkłady (własne; dist.ts ich nie ma):
 *   gevDistribution(loc, scale, shape)     — uogólniony rozkład wartości skrajnych (GEV): gęstość, dystrybuanta, kwantyle, losowanie
 *   gpdDistribution(scale, shape, thr?)    — uogólniony rozkład Pareto (GPD) nadwyżek ponad próg thr
 *   gevLogLikelihood(data, loc, scale, shape) — log-wiarygodność GEV (−Infinity poza nośnikiem)
 *   gpdLogLikelihood(excesses, scale, shape)  — log-wiarygodność GPD dla nadwyżek (wartość − próg)
 * Maksima z bloków:
 *   blockMaxima(values, blockSize)         — maksimum każdego pełnego bloku (np. najgorsza klatka z każdej minuty)
 *   fitGev(maxima)                         — dopasowanie GEV największą wiarygodnością + błędy standardowe
 *   gevReturnLevel(fit, period)            — poziom zwrotu: wartość przekraczana średnio raz na `period` bloków
 *   gevReturnLevelProfile(maxima, period, level?) — poziom zwrotu z przedziałem z profilu wiarygodności
 *   bootstrapGevReturnLevel(maxima, period, rng, opts?) — to samo z przedziałem bootstrapowym (percentylowym)
 * Przekroczenia progu:
 *   thresholdExceedances(values, threshold) — nadwyżki ponad próg, ich liczba i odsetek
 *   thresholdGrid(values, fromP, toP, count) — siatka progów między dwoma percentylami (do wykresów wyboru progu)
 *   meanExcess(values, thresholds, level?) — wykres średniej nadwyżki: średnia (wartość − próg) ponad każdym progiem
 *   fitGpd(values, threshold)              — dopasowanie GPD do nadwyżek największą wiarygodnością + odsetek przekroczeń
 *   shapeStability(values, thresholds)     — kształt i „skala zmodyfikowana" przy różnych progach (powinny być stałe)
 *   tailQuantile(fit, p)                   — skrajny kwantyl rzędu p (np. 0,999) z modelu ogona
 *   tailExceedanceProbability(fit, x)      — szansa, że pojedyncza wartość przekroczy x
 *   expectedExceedances(fit, x, count)     — ile wartości ponad x spodziewać się na `count` obserwacji
 *   returnLevelFromTail(fit, everyN)       — wartość przekraczana średnio raz na `everyN` obserwacji
 *   tailQuantileProfile(values, threshold, p, level?) — skrajny kwantyl z przedziałem z profilu wiarygodności
 *   bootstrapTailQuantile(values, threshold, p, rng, opts?) — skrajny kwantyl z przedziałem bootstrapowym
 * Diagnostyka:
 *   empiricalQuantileQQ(data, quantileFn)  — pary (kwantyl modelu, wartość z danych) do wykresu kwantyl–kwantyl
 * Optymalizacja (cegiełki, używane też przez shrink.ts):
 *   minimizeNelderMead(f, start, steps)    — minimum funkcji wielu zmiennych metodą sympleksu Neldera–Meada (bez pochodnych)
 *   minimizeScalar(f, lo, hi, gridSize?)   — minimum funkcji jednej zmiennej na odcinku: siatka + złoty podział
 *
 * KONWENCJE i odstępstwa od scipy:
 *   • Parametr kształtu `shape` (ξ, „ksi") w GEV ma znak jak w literaturze o ekstremach: ξ > 0 = ciężki ogon (Fréchet),
 *     ξ = 0 = Gumbel, ξ < 0 = ogon ucięty (Weibull). scipy.stats.genextreme używa c = −ξ (ODWROTNY znak)!
 *     gevDistribution(loc, scale, ξ) ≡ genextreme(c=−ξ, loc=loc, scale=scale).
 *   • W GPD znak jest taki sam jak w scipy: gpdDistribution(σ, ξ, u) ≡ genpareto(c=ξ, loc=u, scale=σ).
 *   • Dopasowanie (fitGev, fitGpd) ogranicza kształt do ξ > −1: dla ξ ≤ −1 wiarygodność rośnie bez końca
 *     (gęstość przy górnym końcu nośnika ucieka do nieskończoności) i największa wiarygodność nie istnieje.
 *     scipy tego nie ogranicza. W danych telemetrii (czasy klatek, opóźnienia) ξ ≥ −0,5 praktycznie zawsze.
 *   • fitGpd ustala próg (scipy: genpareto.fit(nadwyżki, floc=0)).
 *   • Profil wiarygodności dla skrajnego kwantyla traktuje odsetek przekroczeń progu jako znany
 *     (niepewność samego odsetka jest pomijana; przy kilkudziesięciu przekroczeniach to mała część całości).
 *   • blockMaxima pomija niepełny ostatni blok.
 *   • Optymalizacja: metoda Neldera–Meada (sympleks), z jednym ponownym startem z najlepszego punktu.
 */

import { Rng } from './rng';
import { openUniform, normalQuantile } from './dist';
import { gammaFunction } from './special';
import { percentileSorted } from './describe';

type Numbers = ArrayLike<number>;

const EULER_GAMMA = 0.5772156649015329;
/** Poniżej tej wartości |ξ| traktujemy kształt jako zero (wzory graniczne: Gumbel / wykładniczy). */
const SHAPE_ZERO = 1e-12;
/** Dolna granica kształtu przy dopasowaniu (patrz KONWENCJE). */
const MIN_FIT_SHAPE = -1;

// ═══════════════════════════════ Rozkłady ═══════════════════════════════

/** Wspólny opis rozkładu ogona — te same nazwy metod co w dist.ts. */
export interface TailDistribution {
  readonly name: string;
  readonly params: Readonly<Record<string, number>>;
  /** Ten sam rozkład w scipy (do ściągi z kodem). */
  readonly scipy: string;
  /** Najmniejsza i największa możliwa wartość. */
  readonly support: readonly [number, number];
  /** Wartość oczekiwana (Infinity, gdy ogon jest tak ciężki, że średnia nie istnieje). */
  readonly mean: number;
  /** Wariancja (Infinity, gdy nie istnieje). */
  readonly variance: number;
  pdf(x: number): number;
  logPdf(x: number): number;
  /** Szansa, że wynik ≤ x. */
  cdf(x: number): number;
  /** Szansa, że wynik > x — liczona wprost, dokładna daleko w ogonie. */
  sf(x: number): number;
  /** x, dla którego cdf(x) = p. */
  quantile(p: number): number;
  /** x, dla którego sf(x) = q (scipy: isf) — dokładny dla maleńkich q. */
  quantileUpper(q: number): number;
  sample(rng: Rng): number;
  sampleMany(rng: Rng, n: number): Float64Array;
}

function checkScale(scale: number, where: string): void {
  if (!(scale > 0) || !Number.isFinite(scale)) throw new Error(`${where}: skala musi być dodatnia, dostałem ${scale}`);
}
function checkFinite(x: number, what: string, where: string): void {
  if (!Number.isFinite(x)) throw new Error(`${where}: ${what} musi być liczbą skończoną, dostałem ${x}`);
}
function checkProbability(p: number, where: string): void {
  if (!(p >= 0 && p <= 1)) throw new Error(`${where}: szansa musi być z przedziału 0…1, dostałem ${p}`);
}
function checkLevel(level: number, where: string): void {
  if (!(level > 0 && level < 1)) throw new Error(`${where}: poziom ufności musi być z przedziału (0, 1), dostałem ${level}`);
}

/**
 * „(e^(ξ·a) − 1) / ξ" bez utraty cyfr przy małym ξ (dla ξ = 0 granica to a).
 * Pojawia się we wszystkich kwantylach GEV i GPD.
 */
function expm1Over(shape: number, a: number): number {
  if (Math.abs(shape) < SHAPE_ZERO) return a;
  return Math.expm1(shape * a) / shape;
}

/**
 * „ln(1 + ξ·z) / ξ" bez utraty cyfr przy małym ξ (dla ξ = 0 granica to z).
 */
function log1pOver(shape: number, z: number): number {
  if (Math.abs(shape) < SHAPE_ZERO) return z;
  return Math.log1p(shape * z) / shape;
}

/**
 * Uogólniony rozkład wartości skrajnych (generalized extreme value, GEV) — rozkład maksimów z bloków.
 *   zmienna standaryzowana z = (x − położenie) / skala,
 *   t = 1 + kształt × z (musi być dodatnie — to wyznacza nośnik),
 *   dystrybuanta = exp(−t^(−1/kształt));  dla kształtu 0: exp(−exp(−z)) (Gumbel),
 *   kwantyl p = położenie + skala × ((−ln p)^(−kształt) − 1) / kształt.
 * UWAGA: scipy genextreme ma c = −kształt (patrz KONWENCJE na górze pliku).
 */
export function gevDistribution(loc: number, scale: number, shape: number): TailDistribution {
  const where = 'gevDistribution';
  checkFinite(loc, 'położenie', where);
  checkScale(scale, where);
  checkFinite(shape, 'kształt', where);
  const xi = shape;
  const zeroShape = Math.abs(xi) < SHAPE_ZERO;
  // nośnik: ξ > 0 → od (μ − σ/ξ) w górę; ξ < 0 → do (μ − σ/ξ) w dół; ξ = 0 → cała prosta
  const end = zeroShape ? NaN : loc - scale / xi;
  const support: [number, number] = zeroShape ? [-Infinity, Infinity] : xi > 0 ? [end, Infinity] : [-Infinity, end];

  /** „−ln F(x)" = t^(−1/ξ) — z tego budujemy cdf, sf i gęstość. Zwraca NaN poza nośnikiem. */
  const minusLogCdf = (x: number): number => {
    const z = (x - loc) / scale;
    if (zeroShape) return Math.exp(-z);
    const t = 1 + xi * z;
    if (t <= 0) return NaN;
    return Math.exp(-log1pOver(xi, z));
  };

  const logPdf = (x: number): number => {
    const z = (x - loc) / scale;
    if (zeroShape) return -Math.log(scale) - z - Math.exp(-z);
    const t = 1 + xi * z;
    if (!(t > 0)) return -Infinity;
    const logT = Math.log1p(xi * z);
    // ln gęstości = −ln σ − (1 + 1/ξ)·ln t − t^(−1/ξ)
    return -Math.log(scale) - (1 + 1 / xi) * logT - Math.exp(-logT / xi);
  };

  const cdf = (x: number): number => {
    if (Number.isNaN(x)) return NaN;
    const m = minusLogCdf(x);
    if (Number.isNaN(m)) return xi > 0 ? 0 : 1; // poniżej dolnego końca (ξ>0) albo powyżej górnego (ξ<0)
    return Math.exp(-m);
  };
  const sf = (x: number): number => {
    if (Number.isNaN(x)) return NaN;
    const m = minusLogCdf(x);
    if (Number.isNaN(m)) return xi > 0 ? 1 : 0;
    return 0 - Math.expm1(-m); // 1 − e^(−m) bez utraty cyfr, gdy m maleńkie (daleki ogon); „0 −", żeby nie było −0
  };
  // kwantyl: y = −ln p, x = μ + σ · (y^(−ξ) − 1)/ξ = μ + σ · expm1(−ξ ln y)/ξ
  const fromMinusLogP = (y: number): number => loc + scale * expm1Over(xi, -Math.log(y));
  const quantile = (p: number): number => {
    checkProbability(p, 'gevDistribution.quantile');
    if (p === 0) return support[0];
    if (p === 1) return support[1];
    return fromMinusLogP(-Math.log(p));
  };
  const quantileUpper = (q: number): number => {
    checkProbability(q, 'gevDistribution.quantileUpper');
    if (q === 0) return support[1];
    if (q === 1) return support[0];
    return fromMinusLogP(-Math.log1p(-q));
  };

  let mean: number;
  let variance: number;
  if (zeroShape) {
    mean = loc + scale * EULER_GAMMA;
    variance = (scale * scale * Math.PI * Math.PI) / 6;
  } else {
    // średnia = μ + σ (Γ(1 − ξ) − 1) / ξ dla ξ < 1; wariancja = σ² (Γ(1 − 2ξ) − Γ(1 − ξ)²) / ξ² dla ξ < 1/2
    mean = xi < 1 ? loc + (scale * (gammaFunction(1 - xi) - 1)) / xi : Infinity;
    if (xi < 0.5) {
      const g1 = gammaFunction(1 - xi);
      const g2 = gammaFunction(1 - 2 * xi);
      variance = (scale * scale * (g2 - g1 * g1)) / (xi * xi);
    } else variance = Infinity;
  }

  const sample = (rng: Rng): number => fromMinusLogP(-Math.log(openUniform(rng)));
  return {
    name: 'uogólniony wartości skrajnych (GEV)',
    params: { loc, scale, shape },
    scipy: `scipy.stats.genextreme(c=${-shape}, loc=${loc}, scale=${scale})`,
    support,
    mean,
    variance,
    pdf: (x) => Math.exp(logPdf(x)),
    logPdf,
    cdf,
    sf,
    quantile,
    quantileUpper,
    sample,
    sampleMany: (rng, n) => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = sample(rng);
      return out;
    },
  };
}

/**
 * Uogólniony rozkład Pareto (generalized Pareto distribution, GPD) — rozkład nadwyżek ponad wysoki próg.
 *   nadwyżka z = (x − próg) / skala ≥ 0,
 *   szansa przekroczenia sf = (1 + kształt × z)^(−1/kształt);  dla kształtu 0: e^(−z) (wykładniczy),
 *   kwantyl p = próg + skala × ((1 − p)^(−kształt) − 1) / kształt.
 * Kształt > 0: ogon ciężki (potęgowy), 0: wykładniczy, < 0: ogon ucięty na próg − skala/kształt.
 * Zgodny ze scipy: genpareto(c=kształt, loc=próg, scale=skala).
 */
export function gpdDistribution(scale: number, shape: number, threshold = 0): TailDistribution {
  const where = 'gpdDistribution';
  checkScale(scale, where);
  checkFinite(shape, 'kształt', where);
  checkFinite(threshold, 'próg', where);
  const xi = shape;
  const zeroShape = Math.abs(xi) < SHAPE_ZERO;
  const upper = !zeroShape && xi < 0 ? threshold - scale / xi : Infinity;
  const support: [number, number] = [threshold, upper];

  /** ln sf = −ln(1 + ξ z)/ξ; NaN poza nośnikiem. */
  const logSf = (x: number): number => {
    const z = (x - threshold) / scale;
    if (z < 0) return 0;
    if (x >= upper) return -Infinity;
    return -log1pOver(xi, z);
  };
  const logPdf = (x: number): number => {
    const z = (x - threshold) / scale;
    if (!(z >= 0) || x > upper) return -Infinity;
    if (zeroShape) return -Math.log(scale) - z;
    if (x === upper) return xi < -1 ? Infinity : xi === -1 ? -Math.log(scale) : -Infinity;
    // ln gęstości = −ln σ − (1 + 1/ξ)·ln(1 + ξ z)
    return -Math.log(scale) - (1 + 1 / xi) * Math.log1p(xi * z);
  };
  const sf = (x: number): number => (Number.isNaN(x) ? NaN : Math.exp(logSf(x)));
  const cdf = (x: number): number => (Number.isNaN(x) ? NaN : 0 - Math.expm1(logSf(x))); // „0 −", żeby nie było −0
  // kwantyl od góry: x = próg + σ · (q^(−ξ) − 1)/ξ = próg + σ · expm1(−ξ ln q)/ξ
  const fromLogUpper = (logQ: number): number => threshold + scale * expm1Over(xi, -logQ);
  const quantile = (p: number): number => {
    checkProbability(p, 'gpdDistribution.quantile');
    if (p === 1) return upper;
    return fromLogUpper(Math.log1p(-p));
  };
  const quantileUpper = (q: number): number => {
    checkProbability(q, 'gpdDistribution.quantileUpper');
    if (q === 0) return upper;
    return fromLogUpper(Math.log(q));
  };
  // średnia = próg + σ / (1 − ξ) dla ξ < 1; wariancja = σ² / ((1 − ξ)² (1 − 2ξ)) dla ξ < 1/2
  const mean = xi < 1 ? threshold + scale / (1 - xi) : Infinity;
  const variance = xi < 0.5 ? (scale * scale) / ((1 - xi) * (1 - xi) * (1 - 2 * xi)) : Infinity;
  const sample = (rng: Rng): number => fromLogUpper(Math.log(openUniform(rng)));
  return {
    name: 'uogólniony Pareto (GPD)',
    params: { scale, shape, threshold },
    scipy: `scipy.stats.genpareto(c=${shape}, loc=${threshold}, scale=${scale})`,
    support,
    mean,
    variance,
    pdf: (x) => Math.exp(logPdf(x)),
    logPdf,
    cdf,
    sf,
    quantile,
    quantileUpper,
    sample,
    sampleMany: (rng, n) => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = sample(rng);
      return out;
    },
  };
}

/**
 * Log-wiarygodność GEV: suma ln gęstości po wszystkich maksimach.
 * „Jak bardzo te parametry pasują do danych" — dopasowanie szuka parametrów z największą wartością.
 * Gdy któryś punkt leży poza nośnikiem albo skala ≤ 0: −Infinity.
 */
export function gevLogLikelihood(data: Numbers, loc: number, scale: number, shape: number): number {
  if (!(scale > 0)) return -Infinity;
  const zeroShape = Math.abs(shape) < SHAPE_ZERO;
  const logScale = Math.log(scale);
  let total = 0;
  for (let i = 0; i < data.length; i++) {
    const z = (data[i] - loc) / scale;
    if (zeroShape) {
      total += -logScale - z - Math.exp(-z);
      continue;
    }
    const t = 1 + shape * z;
    if (!(t > 0)) return -Infinity;
    const logT = Math.log1p(shape * z);
    total += -logScale - (1 + 1 / shape) * logT - Math.exp(-logT / shape);
  }
  return total;
}

/**
 * Log-wiarygodność GPD dla nadwyżek (wartość − próg ≥ 0): suma ln gęstości.
 * Poza nośnikiem albo dla skali ≤ 0: −Infinity.
 */
export function gpdLogLikelihood(excesses: Numbers, scale: number, shape: number): number {
  if (!(scale > 0)) return -Infinity;
  const zeroShape = Math.abs(shape) < SHAPE_ZERO;
  const logScale = Math.log(scale);
  let total = 0;
  for (let i = 0; i < excesses.length; i++) {
    const z = excesses[i] / scale;
    if (z < 0) return -Infinity;
    if (zeroShape) {
      total += -logScale - z;
      continue;
    }
    const t = 1 + shape * z;
    if (!(t > 0)) return -Infinity;
    total += -logScale - (1 + 1 / shape) * Math.log1p(shape * z);
  }
  return total;
}

// ═══════════════════════════════ Optymalizacja (prywatne) ═══════════════════════════════

/**
 * Minimalizacja metodą Neldera–Meada (sympleks): trójkąt (w 2D) albo czworościan (w 3D) punktów
 * „przetacza się" po wykresie funkcji — najgorszy wierzchołek odbijamy przez środek pozostałych,
 * a potem wydłużamy, skracamy albo ściągamy cały sympleks do najlepszego punktu.
 * Nie potrzebuje pochodnych. Kończy, gdy wartości w wierzchołkach i ich rozstaw są maleńkie.
 */
function nelderMead(f: (x: number[]) => number, start: number[], steps: number[], tolerance = 1e-12, maxIterations = 5000): { point: number[]; value: number } {
  const dim = start.length;
  let simplex: number[][] = [start.slice()];
  for (let i = 0; i < dim; i++) {
    const p = start.slice();
    p[i] += steps[i];
    simplex.push(p);
  }
  let values = simplex.map((p) => f(p));
  const order = () => {
    const idx = simplex.map((_, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = idx.map((i) => simplex[i]);
    values = idx.map((i) => values[i]);
  };
  const pointAlong = (centroid: number[], worst: number[], t: number) => centroid.map((c, j) => c + t * (worst[j] - c));
  for (let iter = 0; iter < maxIterations; iter++) {
    order();
    const best = values[0];
    const worstValue = values[dim];
    let spread = 0;
    for (let i = 1; i <= dim; i++) for (let j = 0; j < dim; j++) spread = Math.max(spread, Math.abs(simplex[i][j] - simplex[0][j]) / Math.max(1, Math.abs(simplex[0][j])));
    if (Number.isFinite(best) && Math.abs(worstValue - best) <= tolerance * (Math.abs(best) + tolerance) && spread < 1e-9) break;
    // środek wszystkich wierzchołków poza najgorszym
    const centroid = new Array(dim).fill(0);
    for (let i = 0; i < dim; i++) for (let j = 0; j < dim; j++) centroid[j] += simplex[i][j] / dim;
    const worst = simplex[dim];
    const reflected = pointAlong(centroid, worst, -1);
    const fr = f(reflected);
    if (fr < values[0]) {
      const expanded = pointAlong(centroid, worst, -2);
      const fe = f(expanded);
      if (fe < fr) {
        simplex[dim] = expanded;
        values[dim] = fe;
      } else {
        simplex[dim] = reflected;
        values[dim] = fr;
      }
      continue;
    }
    if (fr < values[dim - 1]) {
      simplex[dim] = reflected;
      values[dim] = fr;
      continue;
    }
    // skrócenie: na zewnątrz (gdy odbity lepszy od najgorszego) albo do środka
    const outside = fr < worstValue;
    const contracted = pointAlong(centroid, worst, outside ? -0.5 : 0.5);
    const fc = f(contracted);
    if (fc < (outside ? fr : worstValue)) {
      simplex[dim] = contracted;
      values[dim] = fc;
      continue;
    }
    // ściągnięcie całego sympleksu do najlepszego punktu
    for (let i = 1; i <= dim; i++) {
      simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]));
      values[i] = f(simplex[i]);
    }
  }
  order();
  return { point: simplex[0], value: values[0] };
}

/**
 * Minimum funkcji wielu zmiennych metodą Neldera–Meada; `steps` = początkowy rozmiar sympleksu w każdym kierunku.
 * Funkcja może zwracać Infinity w punktach niedozwolonych (np. ujemna skala) — sympleks je omija.
 * Dwa przebiegi: drugi startuje z najlepszego punktu pierwszego (chroni przed „zapadnięciem" sympleksu).
 */
export function minimizeNelderMead(f: (x: number[]) => number, start: readonly number[], steps: readonly number[]): { point: number[]; value: number } {
  if (start.length !== steps.length || start.length === 0) throw new Error('minimizeNelderMead: start i steps muszą mieć tę samą, niezerową długość');
  return minimizeWithRestart(f, start.slice(), steps.slice());
}

/** Minimum funkcji jednej zmiennej na odcinku lo…hi: siatka `gridSize` punktów, potem złoty podział wokół najlepszego. */
export function minimizeScalar(f: (x: number) => number, lo: number, hi: number, gridSize = 40): { x: number; value: number } {
  if (!(hi > lo)) throw new Error('minimizeScalar: musi być lo < hi');
  return minimize1d(f, lo, hi, gridSize);
}

/** Nelder–Mead dwa razy: drugi start z najlepszego punktu pierwszego (chroni przed „zapadnięciem" sympleksu). */
function minimizeWithRestart(f: (x: number[]) => number, start: number[], steps: number[]): { point: number[]; value: number } {
  const first = nelderMead(f, start, steps);
  const smallerSteps = steps.map((s) => s * 0.1);
  const second = nelderMead(f, first.point, smallerSteps);
  return second.value <= first.value ? second : first;
}

/** Minimum funkcji jednej zmiennej: siatka punktów, a potem złoty podział wokół najlepszego. */
function minimize1d(f: (x: number) => number, lo: number, hi: number, gridSize = 40): { x: number; value: number } {
  let bestIndex = 0;
  let bestValue = Infinity;
  const step = (hi - lo) / gridSize;
  for (let i = 0; i <= gridSize; i++) {
    const v = f(lo + i * step);
    if (v < bestValue) {
      bestValue = v;
      bestIndex = i;
    }
  }
  let a = lo + Math.max(0, bestIndex - 1) * step;
  let b = lo + Math.min(gridSize, bestIndex + 1) * step;
  const ratio = (Math.sqrt(5) - 1) / 2; // złota proporcja 0,618…
  let c = b - ratio * (b - a);
  let d = a + ratio * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let iter = 0; iter < 200 && b - a > 1e-10 * (1 + Math.abs(a)); iter++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - ratio * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + ratio * (b - a);
      fd = f(d);
    }
  }
  const x = (a + b) / 2;
  const v = f(x);
  return v <= bestValue ? { x, value: v } : { x: lo + bestIndex * step, value: bestValue };
}

/** Pierwiastek funkcji rosnącej albo malejącej na [lo, hi] przez bisekcję (f(lo) i f(hi) mają różne znaki). */
function bisect(f: (x: number) => number, lo: number, hi: number): number {
  let flo = f(lo);
  for (let iter = 0; iter < 200; iter++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm === 0) return mid;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else hi = mid;
    if (Math.abs(hi - lo) <= 1e-10 * (1 + Math.abs(mid))) break;
  }
  return (lo + hi) / 2;
}

/** Macierz drugich pochodnych (hesjan) funkcji f w punkcie x — różnice centralne. */
function numericalHessian(f: (x: number[]) => number, x: number[]): number[][] {
  const dim = x.length;
  const h = x.map((v) => 1e-4 * Math.max(1, Math.abs(v)));
  const H: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const at = (di: number, si: number, dj: number, sj: number) => {
    const p = x.slice();
    p[di] += si * h[di];
    p[dj] += sj * h[dj];
    return f(p);
  };
  const f0 = f(x);
  for (let i = 0; i < dim; i++) {
    const pPlus = x.slice();
    pPlus[i] += h[i];
    const pMinus = x.slice();
    pMinus[i] -= h[i];
    H[i][i] = (f(pPlus) - 2 * f0 + f(pMinus)) / (h[i] * h[i]);
    for (let j = i + 1; j < dim; j++) {
      const v = (at(i, 1, j, 1) - at(i, 1, j, -1) - at(i, -1, j, 1) + at(i, -1, j, -1)) / (4 * h[i] * h[j]);
      H[i][j] = v;
      H[j][i] = v;
    }
  }
  return H;
}

/** Odwrotność małej macierzy symetrycznej eliminacją Gaussa–Jordana; null, gdy osobliwa. */
function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (!(Math.abs(M[pivot][col]) > 1e-300)) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = 0; j < 2 * n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = 0; j < 2 * n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row.slice(n));
}

/** Błędy standardowe = pierwiastki z przekątnej odwrotności hesjanu ujemnej log-wiarygodności. */
function standardErrorsFromHessian(H: number[][]): { covariance: number[][]; standardErrors: number[] } {
  const inv = invertMatrix(H);
  if (!inv) {
    const nan = H.map(() => NaN);
    return { covariance: H.map(() => H.map(() => NaN)), standardErrors: nan };
  }
  return { covariance: inv, standardErrors: inv.map((row, i) => (row[i] > 0 ? Math.sqrt(row[i]) : NaN)) };
}

function sampleMean(xs: Numbers): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}
function sampleVariance(xs: Numbers): number {
  const m = sampleMean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s / (xs.length - 1);
}

/** Kwantyle percentylowe próbek bootstrapowych (interpolacja liniowa jak numpy). */
function percentileInterval(samples: Float64Array, level: number): [number, number] {
  const finite = Float64Array.from(samples.filter((v) => Number.isFinite(v))).sort();
  if (finite.length === 0) return [NaN, NaN];
  const alpha = (1 - level) / 2;
  return [percentileSorted(finite, 100 * alpha), percentileSorted(finite, 100 * (1 - alpha))];
}

// ═══════════════════════════════ Maksima z bloków ═══════════════════════════════

export interface BlockMaxima {
  /** Maksimum każdego pełnego bloku. */
  maxima: Float64Array;
  /** Numer wiersza (w danych wejściowych), w którym padło maksimum bloku. */
  positions: Int32Array;
  blockSize: number;
  /** Liczba pełnych bloków. */
  blocks: number;
  /** Ile wartości z końca pominięto (niepełny ostatni blok). */
  dropped: number;
}

/**
 * Maksima z bloków: dzielimy dane na kolejne kawałki po `blockSize` (np. 3600 klatek = minuta)
 * i z każdego bierzemy największą wartość. Niepełny ostatni blok pomijamy (jego maksimum byłoby zaniżone).
 * Przy remisie bierzemy pierwszą pozycję.
 */
export function blockMaxima(values: Numbers, blockSize: number): BlockMaxima {
  if (!(Number.isInteger(blockSize) && blockSize >= 1)) throw new Error(`blockMaxima: rozmiar bloku musi być liczbą całkowitą ≥ 1, dostałem ${blockSize}`);
  const blocks = Math.floor(values.length / blockSize);
  const maxima = new Float64Array(blocks);
  const positions = new Int32Array(blocks);
  for (let b = 0; b < blocks; b++) {
    let bestIndex = b * blockSize;
    for (let i = b * blockSize + 1; i < (b + 1) * blockSize; i++) if (values[i] > values[bestIndex]) bestIndex = i;
    maxima[b] = values[bestIndex];
    positions[b] = bestIndex;
  }
  return { maxima, positions, blockSize, blocks, dropped: values.length - blocks * blockSize };
}

export interface GevFit {
  loc: number;
  scale: number;
  shape: number;
  logLikelihood: number;
  /** Macierz kowariancji (położenie, skala, kształt) z odwrotności hesjanu; NaN, gdy hesjan osobliwy. */
  covariance: number[][];
  /** Błędy standardowe [położenie, skala, kształt]. */
  standardErrors: number[];
  n: number;
  /** Dopasowany rozkład — gotowy do kwantyli i wykresów. */
  distribution: TailDistribution;
}

/**
 * Dopasowanie GEV największą wiarygodnością (maximum likelihood): szukamy położenia, skali i kształtu,
 * przy których dane maksima są „najbardziej prawdopodobne" (suma ln gęstości największa).
 *   1. start: parametry Gumbela z momentów — skala = √(6 × wariancja) / π, położenie = średnia − 0,5772 × skala, kształt 0,1,
 *   2. sympleks Neldera–Meada po (położenie, ln skala, kształt), kształt ograniczony do > −1,
 *   3. błędy standardowe z krzywizny log-wiarygodności w maksimum (odwrotność hesjanu).
 */
export function fitGev(maxima: Numbers): GevFit {
  const n = maxima.length;
  if (n < 3) throw new Error(`fitGev: potrzeba co najmniej 3 maksimów, dostałem ${n}`);
  for (let i = 0; i < n; i++) checkFinite(maxima[i], 'maksimum', 'fitGev');
  const variance = sampleVariance(maxima);
  if (!(variance > 0)) throw new Error('fitGev: wszystkie maksima są równe — nie da się oszacować rozrzutu');
  const scale0 = Math.sqrt(6 * variance) / Math.PI;
  const loc0 = sampleMean(maxima) - EULER_GAMMA * scale0;
  const negLogLik = (p: number[]): number => {
    if (!(p[2] > MIN_FIT_SHAPE)) return Infinity;
    const ll = gevLogLikelihood(maxima, p[0], Math.exp(p[1]), p[2]);
    return Number.isFinite(ll) ? -ll : Infinity;
  };
  // start z kształtem 0,1 — jeśli poza nośnikiem, próbujemy 0 i −0,1
  let start = [loc0, Math.log(scale0), 0.1];
  for (const s of [0.1, 0, -0.1]) {
    start = [loc0, Math.log(scale0), s];
    if (Number.isFinite(negLogLik(start))) break;
  }
  const best = minimizeWithRestart(negLogLik, start, [0.5 * scale0, 0.3, 0.1]);
  const loc = best.point[0];
  const scale = Math.exp(best.point[1]);
  const shape = best.point[2];
  // hesjan w parametrach (położenie, skala, kształt) — błędy standardowe na zwykłej skali
  const H = numericalHessian((q) => (q[1] > 0 ? -gevLogLikelihood(maxima, q[0], q[1], q[2]) : Infinity), [loc, scale, shape]);
  const { covariance, standardErrors } = standardErrorsFromHessian(H);
  return { loc, scale, shape, logLikelihood: -best.value, covariance, standardErrors, n, distribution: gevDistribution(loc, scale, shape) };
}

/**
 * Poziom zwrotu (return level): wartość, którą maksimum bloku przekracza średnio raz na `period` bloków.
 *   poziom = kwantyl GEV rzędu 1 − 1/okres (liczony „od góry", żeby nie tracić cyfr).
 * Przykład: bloki = minuty, okres 60 → „najgorsza klatka, jaką zobaczymy średnio raz na godzinę".
 */
export function gevReturnLevel(fit: Pick<GevFit, 'loc' | 'scale' | 'shape'>, period: number): number {
  if (!(period > 1)) throw new Error(`gevReturnLevel: okres musi być > 1, dostałem ${period}`);
  return gevDistribution(fit.loc, fit.scale, fit.shape).quantileUpper(1 / period);
}

export interface ProfileInterval {
  estimate: number;
  lower: number;
  upper: number;
  level: number;
  /** Próg na spadek log-wiarygodności: połowa kwantyla chi-kwadrat z 1 stopniem swobody. */
  cutoff: number;
  /** Punkty profilu do wykresu: wartość badanej wielkości i spadek log-wiarygodności względem maksimum. */
  curve: { value: number; drop: number }[];
}

/**
 * Szuka końców przedziału profilowego: tych wartości badanej wielkości, przy których najlepsza możliwa
 * log-wiarygodność spada o `cutoff` względem maksimum. Idziemy od oszacowania na zewnątrz krokami,
 * aż spadek przekroczy próg, a potem dokładnie dzielimy odcinek na pół (bisekcja).
 */
function profileBounds(profileDrop: (value: number) => number, estimate: number, initialStep: number, cutoff: number, lowerLimit = -Infinity): { lower: number; upper: number } {
  const findSide = (direction: 1 | -1): number => {
    let step = initialStep;
    let inside = estimate;
    for (let k = 0; k < 60; k++) {
      let candidate = inside + direction * step;
      if (direction === -1 && candidate <= lowerLimit) candidate = (inside + lowerLimit) / 2;
      const drop = profileDrop(candidate);
      if (drop > cutoff || !Number.isFinite(drop)) return bisect((v) => {
        const d = profileDrop(v);
        return (Number.isFinite(d) ? d : 1e300) - cutoff;
      }, inside, candidate);
      inside = candidate;
      step *= 1.6;
      if (direction === -1 && inside - lowerLimit < 1e-12 * (1 + Math.abs(lowerLimit))) return lowerLimit;
    }
    return direction === 1 ? Infinity : -Infinity;
  };
  return { lower: findSide(-1), upper: findSide(1) };
}

function profileCurve(profileDrop: (value: number) => number, lower: number, upper: number, estimate: number): { value: number; drop: number }[] {
  const curve: { value: number; drop: number }[] = [];
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return curve;
  const lo = lower - 0.25 * (estimate - lower);
  const hi = upper + 0.25 * (upper - estimate);
  for (let i = 0; i <= 24; i++) {
    const value = lo + ((hi - lo) * i) / 24;
    curve.push({ value, drop: profileDrop(value) });
  }
  return curve;
}

/**
 * Poziom zwrotu GEV z przedziałem z profilu wiarygodności (profile likelihood).
 * Słownie: dla każdej kandydującej wartości poziomu zwrotu szukamy NAJLEPSZYCH pozostałych parametrów
 * (położenie wynika wtedy ze wzoru: położenie = poziom − skala × (y^(−kształt) − 1)/kształt, y = −ln(1 − 1/okres));
 * do przedziału należą te wartości, przy których log-wiarygodność spada mniej niż o ½ × kwantyl chi-kwadrat(1).
 * Przedział jest zwykle niesymetryczny — dłuższy w stronę ciężkiego ogona, co lepiej oddaje niepewność niż „± 2 błędy".
 */
export function gevReturnLevelProfile(maxima: Numbers, period: number, level = 0.95): ProfileInterval & { fit: GevFit } {
  checkLevel(level, 'gevReturnLevelProfile');
  const fit = fitGev(maxima);
  const estimate = gevReturnLevel(fit, period);
  const logY = Math.log(-Math.log1p(-1 / period)); // ln(−ln(1 − 1/okres))
  const z = normalQuantile((1 + level) / 2);
  const cutoff = (z * z) / 2;
  // profil: dla ustalonego poziomu zwrotu maksymalizujemy po (ln skala, kształt)
  let warm = [Math.log(fit.scale), fit.shape];
  const profileDrop = (returnLevel: number): number => {
    const negLogLik = (p: number[]): number => {
      const shape = p[1];
      if (!(shape > MIN_FIT_SHAPE)) return Infinity;
      const scale = Math.exp(p[0]);
      const loc = returnLevel - scale * expm1Over(shape, -logY);
      const ll = gevLogLikelihood(maxima, loc, scale, shape);
      return Number.isFinite(ll) ? -ll : Infinity;
    };
    let start = warm;
    if (!Number.isFinite(negLogLik(start))) start = [Math.log(fit.scale), fit.shape];
    if (!Number.isFinite(negLogLik(start))) start = [Math.log(fit.scale), 0];
    const best = minimizeWithRestart(negLogLik, start, [0.2, 0.05]);
    if (Number.isFinite(best.value)) warm = best.point;
    return Math.max(0, best.value + fit.logLikelihood);
  };
  const step = Math.max(fit.standardErrors[0], 0.05 * fit.scale) || 0.1 * fit.scale;
  const { lower, upper } = profileBounds(profileDrop, estimate, step, cutoff);
  const curve = profileCurve(profileDrop, lower, upper, estimate);
  return { estimate, lower, upper, level, cutoff, curve, fit };
}

export interface BootstrapInterval {
  estimate: number;
  lower: number;
  upper: number;
  level: number;
  /** Wynik z każdej próby bootstrapowej (NaN, gdy dopasowanie się nie udało). */
  samples: Float64Array;
}

/**
 * Poziom zwrotu GEV z przedziałem bootstrapowym: losujemy maksima ze zwracaniem, dopasowujemy GEV od nowa,
 * liczymy poziom zwrotu; przedział = percentyle (1 − poziom)/2 i (1 + poziom)/2 wyników.
 */
export function bootstrapGevReturnLevel(maxima: Numbers, period: number, rng: Rng, options: { resamples?: number; level?: number } = {}): BootstrapInterval {
  const resamples = options.resamples ?? 200;
  const level = options.level ?? 0.95;
  checkLevel(level, 'bootstrapGevReturnLevel');
  const estimate = gevReturnLevel(fitGev(maxima), period);
  const n = maxima.length;
  const resample = new Float64Array(n);
  const samples = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    for (let i = 0; i < n; i++) resample[i] = maxima[rng.int(0, n - 1)];
    try {
      samples[b] = gevReturnLevel(fitGev(resample), period);
    } catch {
      samples[b] = NaN;
    }
  }
  const [lower, upper] = percentileInterval(samples, level);
  return { estimate, lower, upper, level, samples };
}

// ═══════════════════════════════ Przekroczenia progu ═══════════════════════════════

export interface Exceedances {
  threshold: number;
  /** Nadwyżki = wartość − próg, tylko dla wartości ŚCIŚLE większych od progu. */
  excesses: Float64Array;
  /** Numery wierszy przekroczeń. */
  indices: Int32Array;
  count: number;
  /** Wszystkich obserwacji. */
  total: number;
  /** Odsetek przekroczeń = liczba przekroczeń / liczba wszystkich. */
  rate: number;
}

/** Przekroczenia progu: które wartości są większe od progu i o ile (nadwyżka = wartość − próg). */
export function thresholdExceedances(values: Numbers, threshold: number): Exceedances {
  const idx: number[] = [];
  for (let i = 0; i < values.length; i++) if (values[i] > threshold) idx.push(i);
  const excesses = Float64Array.from(idx, (i) => values[i] - threshold);
  return { threshold, excesses, indices: Int32Array.from(idx), count: idx.length, total: values.length, rate: values.length === 0 ? NaN : idx.length / values.length };
}

/** `count` progów równo rozłożonych między percentylem fromP a toP (oba 0…100) danych. */
export function thresholdGrid(values: Numbers, fromP: number, toP: number, count: number): Float64Array {
  if (values.length === 0) throw new Error('thresholdGrid: puste dane');
  if (!(count >= 1)) throw new Error('thresholdGrid: liczba progów musi być ≥ 1');
  const sorted = Float64Array.from(values).sort();
  const lo = percentileSorted(sorted, fromP);
  const hi = percentileSorted(sorted, toP);
  if (count === 1) return Float64Array.of(lo);
  return Float64Array.from({ length: count }, (_, i) => lo + ((hi - lo) * i) / (count - 1));
}

export interface MeanExcessRow {
  threshold: number;
  /** Średnia nadwyżka = średnia (wartość − próg) wśród wartości ponad progiem. */
  meanExcess: number;
  count: number;
  /** Przedział: średnia nadwyżka ± z × odchylenie nadwyżek / √liczba (NaN przy mniej niż 2 przekroczeniach). */
  lower: number;
  upper: number;
}

/**
 * Wykres średniej nadwyżki (mean excess / mean residual life plot) — narzędzie do wyboru progu.
 *   średnia nadwyżka(próg) = suma (wartość − próg) ponad progiem / liczba wartości ponad progiem.
 * Jeśli ogon ma rozkład GPD, wykres jest od pewnego progu w górę LINIĄ PROSTĄ
 * (nachylenie = kształt / (1 − kształt)). Próg wybieramy tam, gdzie wykres zaczyna być prosty;
 * daleko w prawo zostaje mało punktów i wykres skacze.
 */
export function meanExcess(values: Numbers, thresholds: Numbers, level = 0.95): MeanExcessRow[] {
  checkLevel(level, 'meanExcess');
  const z = normalQuantile((1 + level) / 2);
  const rows: MeanExcessRow[] = [];
  for (let t = 0; t < thresholds.length; t++) {
    const threshold = thresholds[t];
    let count = 0;
    let sum = 0;
    for (let i = 0; i < values.length; i++) if (values[i] > threshold) {
      count++;
      sum += values[i] - threshold;
    }
    const mean = count === 0 ? NaN : sum / count;
    let ss = 0;
    for (let i = 0; i < values.length; i++) if (values[i] > threshold) ss += (values[i] - threshold - mean) ** 2;
    const half = count >= 2 ? z * Math.sqrt(ss / (count - 1) / count) : NaN;
    rows.push({ threshold, meanExcess: mean, count, lower: mean - half, upper: mean + half });
  }
  return rows;
}

export interface GpdFit {
  threshold: number;
  scale: number;
  shape: number;
  logLikelihood: number;
  /** Macierz kowariancji (skala, kształt); NaN, gdy hesjan osobliwy. */
  covariance: number[][];
  /** Błędy standardowe [skala, kształt]. */
  standardErrors: number[];
  /** Liczba przekroczeń progu. */
  count: number;
  /** Wszystkich obserwacji. */
  total: number;
  /** Odsetek przekroczeń progu ζ = liczba przekroczeń / liczba wszystkich. */
  exceedanceRate: number;
  /** Rozkład nadwyżek przesunięty o próg (wartości ≥ próg). */
  distribution: TailDistribution;
}

/** Dopasowanie GPD do samych nadwyżek (bez odsetka) — używane przez fitGpd i bootstrap. */
function fitGpdExcesses(excesses: Numbers): { scale: number; shape: number; logLikelihood: number } {
  const k = excesses.length;
  const m = sampleMean(excesses);
  const v = sampleVariance(excesses);
  if (!(v > 0)) throw new Error('fitGpd: wszystkie nadwyżki są równe — nie da się oszacować rozrzutu');
  // start z metody momentów: kształt = ½ (1 − średnia²/wariancja), skala = ½ średnia (średnia²/wariancja + 1)
  let shape0 = 0.5 * (1 - (m * m) / v);
  shape0 = Math.min(0.9, Math.max(-0.5, shape0));
  let scale0 = 0.5 * m * ((m * m) / v + 1);
  const negLogLik = (p: number[]): number => {
    if (!(p[1] > MIN_FIT_SHAPE)) return Infinity;
    const ll = gpdLogLikelihood(excesses, Math.exp(p[0]), p[1]);
    return Number.isFinite(ll) ? -ll : Infinity;
  };
  let maxExcess = 0;
  for (let i = 0; i < k; i++) maxExcess = Math.max(maxExcess, excesses[i]);
  // ujemny kształt ucina ogon na skala/|kształt| — jeśli start jest poza nośnikiem, poszerzamy skalę
  if (!Number.isFinite(negLogLik([Math.log(scale0), shape0]))) scale0 = -shape0 * maxExcess * 1.1;
  if (!Number.isFinite(negLogLik([Math.log(scale0), shape0]))) {
    shape0 = 0;
    scale0 = m;
  }
  const best = minimizeWithRestart(negLogLik, [Math.log(scale0), shape0], [0.3, 0.1]);
  return { scale: Math.exp(best.point[0]), shape: best.point[1], logLikelihood: -best.value };
}

/**
 * Dopasowanie uogólnionego rozkładu Pareto do nadwyżek ponad próg (peaks over threshold).
 *   1. nadwyżki = wartości ponad progiem − próg,
 *   2. start z metody momentów, potem sympleks Neldera–Meada po (ln skala, kształt), kształt > −1,
 *   3. odsetek przekroczeń = liczba nadwyżek / liczba wszystkich (potrzebny do skrajnych kwantyli całych danych),
 *   4. błędy standardowe z hesjanu.
 * Wymaga co najmniej 3 przekroczeń (rozsądnie: 30 i więcej).
 */
export function fitGpd(values: Numbers, threshold: number): GpdFit {
  checkFinite(threshold, 'próg', 'fitGpd');
  const ex = thresholdExceedances(values, threshold);
  if (ex.count < 3) throw new Error(`fitGpd: za mało przekroczeń progu (${ex.count}); potrzeba co najmniej 3`);
  const { scale, shape, logLikelihood } = fitGpdExcesses(ex.excesses);
  const H = numericalHessian((q) => (q[0] > 0 ? -gpdLogLikelihood(ex.excesses, q[0], q[1]) : Infinity), [scale, shape]);
  const { covariance, standardErrors } = standardErrorsFromHessian(H);
  return {
    threshold, scale, shape, logLikelihood, covariance, standardErrors,
    count: ex.count, total: ex.total, exceedanceRate: ex.rate,
    distribution: gpdDistribution(scale, shape, threshold),
  };
}

export interface ShapeStabilityRow {
  threshold: number;
  count: number;
  shape: number;
  shapeStandardError: number;
  scale: number;
  /** Skala zmodyfikowana = skala − kształt × próg: jeśli GPD pasuje od niższego progu, nie zależy od progu. */
  modifiedScale: number;
}

/**
 * Stabilność parametrów przy zmianie progu: dla każdego progu dopasowujemy GPD.
 * Jeżeli ogon naprawdę jest GPD od progu u₀, to dla wyższych progów kształt zostaje taki sam,
 * a skala zmienia się liniowo — więc „skala − kształt × próg" też jest stała. Wybieramy najniższy próg,
 * od którego oba wykresy są płaskie (w granicach błędów). Progi z mniej niż 3 przekroczeniami pomijamy.
 */
export function shapeStability(values: Numbers, thresholds: Numbers): ShapeStabilityRow[] {
  const rows: ShapeStabilityRow[] = [];
  for (let t = 0; t < thresholds.length; t++) {
    const threshold = thresholds[t];
    const ex = thresholdExceedances(values, threshold);
    if (ex.count < 3) continue;
    const fit = fitGpd(values, threshold);
    rows.push({ threshold, count: fit.count, shape: fit.shape, shapeStandardError: fit.standardErrors[1], scale: fit.scale, modifiedScale: fit.scale - fit.shape * threshold });
  }
  return rows;
}

type TailModel = Pick<GpdFit, 'threshold' | 'scale' | 'shape' | 'exceedanceRate'>;

/**
 * Skrajny kwantyl całych danych z modelu ogona (np. p = 0,999 → p99,9).
 *   szansa przekroczenia progu ζ = odsetek przekroczeń,
 *   kwantyl = próg + skala × (((1 − p) / ζ)^(−kształt) − 1) / kształt.
 * Słownie: „1 − p" to szansa przekroczenia szukanej wartości; dzielimy ją przez ζ, bo GPD opisuje
 * tylko wartości ponad progiem. Wymaga p ≥ 1 − ζ (kwantyl musi leżeć ponad progiem).
 */
export function tailQuantile(fit: TailModel, p: number): number {
  checkProbability(p, 'tailQuantile');
  const zeta = fit.exceedanceRate;
  if (p < 1 - zeta) throw new Error(`tailQuantile: p = ${p} leży poniżej progu (model ogona działa od p ≥ ${1 - zeta})`);
  if (p === 1) return gpdDistribution(fit.scale, fit.shape, fit.threshold).support[1];
  // (1 − p)/ζ = szansa przekroczenia w „świecie nadwyżek"
  const conditional = (1 - p) / zeta;
  return fit.threshold + fit.scale * expm1Over(fit.shape, -Math.log(conditional));
}

/**
 * Szansa, że pojedyncza obserwacja przekroczy x (x ≥ próg):
 *   szansa = odsetek przekroczeń progu × szansa, że nadwyżka przekroczy (x − próg)
 *          = ζ × (1 + kształt × (x − próg) / skala)^(−1/kształt).
 */
export function tailExceedanceProbability(fit: TailModel, x: number): number {
  if (x < fit.threshold) throw new Error(`tailExceedanceProbability: x = ${x} leży poniżej progu ${fit.threshold}; model ogona działa tylko ponad progiem`);
  return fit.exceedanceRate * gpdDistribution(fit.scale, fit.shape, fit.threshold).sf(x);
}

/**
 * Ile obserwacji ponad x spodziewać się w `count` obserwacjach:
 *   oczekiwana liczba = liczba obserwacji × szansa przekroczenia x.
 * Np. „ile przycięć powyżej 200 ms w milionie klatek".
 */
export function expectedExceedances(fit: TailModel, x: number, count: number): number {
  return count * tailExceedanceProbability(fit, x);
}

/**
 * Poziom zwrotu z modelu ogona: wartość przekraczana średnio raz na `everyN` obserwacji
 *   = kwantyl rzędu 1 − 1/everyN.  Np. everyN = 10 000 → „raz na 10 000 klatek".
 */
export function returnLevelFromTail(fit: TailModel, everyN: number): number {
  if (!(everyN > 1)) throw new Error(`returnLevelFromTail: everyN musi być > 1, dostałem ${everyN}`);
  return tailQuantile(fit, 1 - 1 / everyN);
}

/**
 * Skrajny kwantyl (np. p99,9) z przedziałem z profilu wiarygodności.
 * Dla kandydującej wartości kwantyla x skalę wyznacza wzór (wtedy zostaje tylko kształt do dobrania):
 *   skala = (x − próg) × kształt / (((1 − p)/ζ)^(−kształt) − 1),
 * kształt dobieramy tak, by log-wiarygodność była największa (siatka + złoty podział na przedziale −0,95…2).
 * Do przedziału należą te x, przy których spadek log-wiarygodności < ½ × kwantyl chi-kwadrat(1).
 * Odsetek przekroczeń ζ traktujemy jako znany (patrz KONWENCJE).
 */
export function tailQuantileProfile(values: Numbers, threshold: number, p: number, level = 0.95): ProfileInterval & { fit: GpdFit } {
  checkLevel(level, 'tailQuantileProfile');
  const fit = fitGpd(values, threshold);
  const estimate = tailQuantile(fit, p);
  const excesses = thresholdExceedances(values, threshold).excesses;
  const logConditional = Math.log((1 - p) / fit.exceedanceRate); // ln((1 − p)/ζ) < 0
  const z = normalQuantile((1 + level) / 2);
  const cutoff = (z * z) / 2;
  const profileDrop = (quantileValue: number): number => {
    const height = quantileValue - threshold;
    if (!(height > 0)) return Infinity;
    const negLogLik = (shape: number): number => {
      const scale = height / expm1Over(shape, -logConditional);
      const ll = gpdLogLikelihood(excesses, scale, shape);
      return Number.isFinite(ll) ? -ll : 1e300;
    };
    const best = minimize1d(negLogLik, -0.95, 2);
    return Math.max(0, best.value + fit.logLikelihood);
  };
  const step = Math.max(fit.scale * 0.05, (estimate - threshold) * 0.05);
  const { lower, upper } = profileBounds(profileDrop, estimate, step, cutoff, threshold);
  const curve = profileCurve(profileDrop, lower, upper, estimate);
  return { estimate, lower, upper, level, cutoff, curve, fit };
}

/**
 * Skrajny kwantyl z przedziałem bootstrapowym: losujemy CAŁE dane ze zwracaniem (więc liczba przekroczeń
 * też się losuje), dopasowujemy GPD ponad tym samym progiem, liczymy kwantyl; przedział = percentyle wyników.
 * Wolniejsze od profilu (setki dopasowań), ale uwzględnia też niepewność odsetka przekroczeń.
 */
export function bootstrapTailQuantile(values: Numbers, threshold: number, p: number, rng: Rng, options: { resamples?: number; level?: number } = {}): BootstrapInterval {
  const resamples = options.resamples ?? 200;
  const level = options.level ?? 0.95;
  checkLevel(level, 'bootstrapTailQuantile');
  const estimate = tailQuantile(fitGpd(values, threshold), p);
  const n = values.length;
  const samples = new Float64Array(resamples);
  const excessBuffer: number[] = [];
  for (let b = 0; b < resamples; b++) {
    excessBuffer.length = 0;
    for (let i = 0; i < n; i++) {
      const v = values[rng.int(0, n - 1)];
      if (v > threshold) excessBuffer.push(v - threshold);
    }
    const rate = excessBuffer.length / n;
    if (excessBuffer.length < 3 || p < 1 - rate) {
      samples[b] = NaN;
      continue;
    }
    try {
      const f = fitGpdExcesses(excessBuffer);
      samples[b] = tailQuantile({ threshold, scale: f.scale, shape: f.shape, exceedanceRate: rate }, p);
    } catch {
      samples[b] = NaN;
    }
  }
  const [lower, upper] = percentileInterval(samples, level);
  return { estimate, lower, upper, level, samples };
}

// ═══════════════════════════════ Diagnostyka ═══════════════════════════════

/**
 * Pary do wykresu kwantyl–kwantyl: dane posortowane rosnąco kontra kwantyle modelu
 * w pozycjach k / (n + 1) (k = 1…n). Punkty na przekątnej = model dobrze opisuje ogon.
 */
export function empiricalQuantileQQ(data: Numbers, quantileFn: (p: number) => number): { theoretical: Float64Array; empirical: Float64Array } {
  const empirical = Float64Array.from(data).sort();
  const n = empirical.length;
  const theoretical = Float64Array.from({ length: n }, (_, k) => quantileFn((k + 1) / (n + 1)));
  return { theoretical, empirical };
}
