/**
 * Wielkości efektu (lekcja 7.5): „jak duża jest różnica", podawane OBOK wartości p.
 * Wartość p mówi, czy wynik da się wytłumaczyć przypadkiem; wielkość efektu — czy jest wart uwagi.
 * Przy ogromnej próbie istotne staje się wszystko, a wielkość efektu zostaje taka sama.
 *
 * SPIS FUNKCJI
 *   cohensD(a, b, level?)                 d Cohena: różnica średnich (b − a) / wspólne odchylenie; przedział przybliżony
 *   hedgesG(a, b, level?)                 g Hedgesa: d Cohena pomniejszone o obciążenie małej próby
 *   cohensDOneSample(xs, reference, level?)  d dla jednej próby (albo różnic w parach): (średnia − odniesienie) / odchylenie
 *   probabilityOfSuperiority(a, b)        szansa, że losowy z b przewyższa losowego z a (remis = pół); to samo co AUC
 *   rankBiserial(a, b)                    korelacja rangowo-dwuseryjna = 2 × szansa przewyższenia − 1
 *   oddsRatio(table, level?, correction?) iloraz szans z tabeli 2×2 z przedziałem Woolfa (logarytmicznym)
 *   relativeRisk(eventsA, nA, eventsB, nB, level?)  ryzyko względne ryzyko B / ryzyko A z przedziałem Katza
 *   riskDifference(eventsA, nA, eventsB, nB, level?, method?)  różnica ryzyk B − A (przedział Newcombe'a albo Walda)
 *   cohensH(pA, pB)                       h Cohena dla dwóch odsetków: różnica po przekształceniu 2·arcsin(pierwiastek(p))
 *   cohensW(observed, expectedProbs)      w Cohena dla zgodności: pierwiastek(chi² / liczebność)
 *   expectedCounts(table)                 tabela oczekiwana „gdyby nie było związku": suma wiersza × suma kolumny / całość
 *   pearsonChiSquare(table)               suma (zaobserwowane − oczekiwane)² / oczekiwane (bez poprawki Yatesa)
 *   cramersV(table)                       V Craméra: siła związku dwóch cech kategorycznych (0 … 1)
 *   phiCoefficient(table)                 współczynnik phi dla tabeli 2×2 (ze znakiem)
 *   etaSquared(groups)                    eta-kwadrat: część rozrzutu wyjaśniona podziałem na grupy
 *   omegaSquared(groups)                  omega-kwadrat: eta-kwadrat poprawiona na obciążenie
 *   pairsWonByB(a, b)                     liczba par (a, b) z b > a plus połowa remisów (U Manna–Whitneya), przez sortowanie
 *   sumsOfSquares(groups)                 sumy kwadratów analizy wariancji: między, wewnątrz, całkowita
 *   Table2x2                              typ tabeli 2×2 [[a, b], [c, d]]
 *
 * KONWENCJE: kierunek zawsze „b względem a" (jak „po − przed"). Tabela 2×2: wiersze = grupy (A, B),
 * kolumny = (zdarzenie, brak zdarzenia): [[a, b], [c, d]] — iloraz szans = (a × d) / (b × c), jak scipy.stats.contingency.odds_ratio.
 * UWAGA kierunek: oddsRatio liczy szanse wiersza 1 względem wiersza 2 (dokładnie jak scipy), a relativeRisk — B względem A.
 */

import { variance } from './describe';
import { normalQuantile } from './dist';
import { diffProportionsCI, type DiffProportionsMethod } from './estimate';
import { logGamma } from './special';
import { checkLevel, meanAndVariance, type EffectSize } from './htest-core';

function z(level: number): number {
  return normalQuantile((1 + level) / 2);
}

/**
 * d Cohena dla dwóch grup:
 *   wspólna wariancja = ((nA − 1) × wariancja A + (nB − 1) × wariancja B) / (nA + nB − 2),
 *   d = (średnia B − średnia A) / pierwiastek(wspólna wariancja).
 * Przedział (przybliżenie Hedgesa–Olkina, rozkład normalny):
 *   błąd d = pierwiastek((nA + nB) / (nA × nB) + d² / (2 × (nA + nB))),   d ± z × błąd.
 * Dokładny przedział wymaga odwracania niecentralnego t — przybliżenie różni się od niego o kilka setnych przy n ≈ 10.
 */
export function cohensD(a: ArrayLike<number>, b: ArrayLike<number>, level = 0.95): EffectSize {
  checkLevel(level, 'cohensD');
  const A = meanAndVariance(a);
  const B = meanAndVariance(b);
  const pooled = ((A.n - 1) * A.variance + (B.n - 1) * B.variance) / (A.n + B.n - 2);
  const d = A.n < 2 || B.n < 2 ? NaN : (B.mean - A.mean) / Math.sqrt(pooled);
  const se = Math.sqrt((A.n + B.n) / (A.n * B.n) + (d * d) / (2 * (A.n + B.n)));
  return { key: 'cohensD', name: 'd Cohena', value: d, lower: d - z(level) * se, upper: d + z(level) * se, level };
}

/**
 * Poprawka małej próby J dla df stopni swobody (dokładna, przez funkcję gamma):
 *   J = Γ(df/2) / (pierwiastek(df/2) × Γ((df − 1)/2))  ≈ 1 − 3 / (4·df − 1).
 */
function smallSampleCorrection(df: number): number {
  if (!(df > 1)) return NaN;
  return Math.exp(logGamma(df / 2) - 0.5 * Math.log(df / 2) - logGamma((df - 1) / 2));
}

/** g Hedgesa = d Cohena × J (df = nA + nB − 2); przedział = przedział d × J. */
export function hedgesG(a: ArrayLike<number>, b: ArrayLike<number>, level = 0.95): EffectSize {
  const d = cohensD(a, b, level);
  const J = smallSampleCorrection(a.length + b.length - 2);
  return { key: 'hedgesG', name: 'g Hedgesa', value: d.value * J, lower: d.lower! * J, upper: d.upper! * J, level };
}

/**
 * d dla jednej próby (dla par: d_z na różnicach):  d = (średnia − odniesienie) / odchylenie (n − 1).
 * Przedział przybliżony: błąd = pierwiastek(1/n + d² / (2n)).
 */
export function cohensDOneSample(xs: ArrayLike<number>, reference = 0, level = 0.95): EffectSize {
  checkLevel(level, 'cohensDOneSample');
  const { n, mean, variance: v } = meanAndVariance(xs);
  const d = (mean - reference) / Math.sqrt(v);
  const se = Math.sqrt(1 / n + (d * d) / (2 * n));
  return { key: 'cohensD', name: 'd Cohena (jedna próba)', value: d, lower: d - z(level) * se, upper: d + z(level) * se, level };
}

/** U dla grupy b: liczba par (a, b), w których b > a, plus połowa remisów. Liczone przez sortowanie, nie przez wszystkie pary. */
export function pairsWonByB(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const sortedA = Float64Array.from(a).sort();
  let won = 0;
  for (let j = 0; j < b.length; j++) {
    // ile a jest < b[j] i ile = b[j] — dwa wyszukiwania binarne
    const below = lowerBound(sortedA, b[j]);
    const notAbove = upperBound(sortedA, b[j]);
    won += below + 0.5 * (notAbove - below);
  }
  return won;
}

function lowerBound(sorted: Float64Array, x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(sorted: Float64Array, x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Szansa przewyższenia (common language effect size, AUC):
 *   szansa = (pary, w których b > a, + ½ × pary remisowe) / (nA × nB).
 * 0,5 = brak przewagi; 0,7 = losowa sesja z b w 70% par wypada wyżej niż losowa z a.
 */
export function probabilityOfSuperiority(a: ArrayLike<number>, b: ArrayLike<number>): EffectSize {
  const value = a.length && b.length ? pairsWonByB(a, b) / (a.length * b.length) : NaN;
  return { key: 'probabilityOfSuperiority', name: 'szansa przewyższenia (b > a)', value };
}

/** Korelacja rangowo-dwuseryjna: 2 × szansa przewyższenia − 1 (od −1 do 1). */
export function rankBiserial(a: ArrayLike<number>, b: ArrayLike<number>): EffectSize {
  return { key: 'rankBiserial', name: 'korelacja rangowo-dwuseryjna', value: 2 * probabilityOfSuperiority(a, b).value - 1 };
}

/** Tabela 2×2: [[a, b], [c, d]]. */
export type Table2x2 = readonly [readonly [number, number], readonly [number, number]];

function checkTable(table: ArrayLike<ArrayLike<number>>, where: string): void {
  if (table.length === 0) throw new Error(`${where}: pusta tabela`);
  const cols = table[0].length;
  for (let i = 0; i < table.length; i++) {
    if (table[i].length !== cols) throw new Error(`${where}: wiersze tabeli mają różną długość`);
    for (let j = 0; j < cols; j++) {
      const v = table[i][j];
      if (!(v >= 0) || !Number.isFinite(v)) throw new Error(`${where}: liczebności muszą być nieujemne, dostałem ${v}`);
    }
  }
}

/**
 * Iloraz szans (odds ratio) z tabeli [[a, b], [c, d]]:
 *   szanse w wierszu 1 = a / b,  szanse w wierszu 2 = c / d,  iloraz = (a × d) / (b × c).
 * Przedział Woolfa: ln(iloraz) ± z × pierwiastek(1/a + 1/b + 1/c + 1/d), potem e^(…).
 * correction = true: do każdej komórki dodajemy ½ (Haldane–Anscombe) — tylko gdy jakaś komórka jest zerem.
 * Zgodne ze scipy.stats.contingency.odds_ratio(table, kind='sample') i jego confidence_interval.
 */
export function oddsRatio(table: Table2x2, level = 0.95, correction = false): EffectSize {
  checkTable(table, 'oddsRatio');
  checkLevel(level, 'oddsRatio');
  let [[a, b], [c, d]] = table;
  if (correction && (a === 0 || b === 0 || c === 0 || d === 0)) {
    a += 0.5;
    b += 0.5;
    c += 0.5;
    d += 0.5;
  }
  const value = (a * d) / (b * c);
  const se = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
  const hasZero = a === 0 || b === 0 || c === 0 || d === 0;
  const lower = hasZero ? (value === 0 ? 0 : NaN) : Math.exp(Math.log(value) - z(level) * se);
  const upper = hasZero ? (value === Infinity ? Infinity : NaN) : Math.exp(Math.log(value) + z(level) * se);
  return { key: 'oddsRatio', name: 'iloraz szans', value, lower, upper, level };
}

/**
 * Ryzyko względne (relative risk): ryzyko B / ryzyko A, gdzie ryzyko = zdarzenia / liczebność.
 * Przedział Katza: ln(ryzyko względne) ± z × pierwiastek(1/zdarzeniaB − 1/nB + 1/zdarzeniaA − 1/nA).
 * Zgodne ze scipy.stats.contingency.relative_risk(eventsB, nB, eventsA, nA) (B to „exposed").
 */
export function relativeRisk(eventsA: number, nA: number, eventsB: number, nB: number, level = 0.95): EffectSize {
  checkLevel(level, 'relativeRisk');
  if (!(eventsA >= 0 && eventsA <= nA && eventsB >= 0 && eventsB <= nB && nA > 0 && nB > 0)) {
    throw new Error('relativeRisk: zdarzenia muszą być między 0 a liczebnością grupy');
  }
  const value = eventsB / nB / (eventsA / nA);
  const se = Math.sqrt(1 / eventsB - 1 / nB + 1 / eventsA - 1 / nA);
  const finite = eventsA > 0 && eventsB > 0;
  return {
    key: 'relativeRisk',
    name: 'ryzyko względne (B / A)',
    value,
    lower: finite ? Math.exp(Math.log(value) - z(level) * se) : eventsB === 0 ? 0 : NaN,
    upper: finite ? Math.exp(Math.log(value) + z(level) * se) : eventsA === 0 ? Infinity : NaN,
    level,
  };
}

/** Różnica ryzyk B − A z przedziałem (domyślnie Newcombe'a — dobry także przy rzadkich zdarzeniach). */
export function riskDifference(eventsA: number, nA: number, eventsB: number, nB: number, level = 0.95, method: DiffProportionsMethod = 'newcombe'): EffectSize {
  const ci = diffProportionsCI(eventsA, nA, eventsB, nB, level, method);
  return { key: 'riskDifference', name: 'różnica ryzyk (B − A)', value: ci.estimate, lower: ci.lower, upper: ci.upper, level };
}

/** h Cohena: 2·arcsin(pierwiastek(pB)) − 2·arcsin(pierwiastek(pA)). Przekształcenie wyrównuje „ważność" różnic przy 0,5 i przy 0,01. */
export function cohensH(pA: number, pB: number): EffectSize {
  if (!(pA >= 0 && pA <= 1 && pB >= 0 && pB <= 1)) throw new Error('cohensH: odsetki muszą leżeć w [0, 1]');
  return { key: 'cohensH', name: 'h Cohena', value: 2 * Math.asin(Math.sqrt(pB)) - 2 * Math.asin(Math.sqrt(pA)) };
}

/** w Cohena (zgodność z rozkładem): pierwiastek z (suma (odsetek obs. − odsetek oczek.)² / odsetek oczek.) = pierwiastek(chi² / n). */
export function cohensW(observed: ArrayLike<number>, expectedProbs: ArrayLike<number>): EffectSize {
  let n = 0;
  let probTotal = 0;
  for (let i = 0; i < observed.length; i++) {
    n += observed[i];
    probTotal += expectedProbs[i];
  }
  let total = 0;
  for (let i = 0; i < observed.length; i++) {
    const p0 = expectedProbs[i] / probTotal;
    total += (observed[i] / n - p0) ** 2 / p0;
  }
  return { key: 'cohensW', name: 'w Cohena', value: Math.sqrt(total) };
}

/** Tabela oczekiwana „gdyby cechy były niezależne": oczekiwana komórka = suma jej wiersza × suma jej kolumny / suma wszystkich. */
export function expectedCounts(table: ArrayLike<ArrayLike<number>>): number[][] {
  checkTable(table, 'expectedCounts');
  const rows = table.length;
  const cols = table[0].length;
  const rowSums = new Array<number>(rows).fill(0);
  const colSums = new Array<number>(cols).fill(0);
  let total = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      rowSums[i] += table[i][j];
      colSums[j] += table[i][j];
      total += table[i][j];
    }
  }
  return rowSums.map((r) => colSums.map((c) => (r * c) / total));
}

/** chi² Pearsona dla tabeli: suma po komórkach (zaobserwowane − oczekiwane)² / oczekiwane (bez poprawki Yatesa). */
export function pearsonChiSquare(table: ArrayLike<ArrayLike<number>>): number {
  const expected = expectedCounts(table);
  let total = 0;
  for (let i = 0; i < expected.length; i++) {
    for (let j = 0; j < expected[i].length; j++) total += (table[i][j] - expected[i][j]) ** 2 / expected[i][j];
  }
  return total;
}

/**
 * V Craméra: V = pierwiastek(chi² / (całość × (mniejszy wymiar tabeli − 1))).
 * 0 = brak związku, 1 = jedna cecha wyznacza drugą. Zgodne ze scipy.stats.contingency.association(table, 'cramer').
 */
export function cramersV(table: ArrayLike<ArrayLike<number>>): EffectSize {
  let total = 0;
  for (let i = 0; i < table.length; i++) for (let j = 0; j < table[i].length; j++) total += table[i][j];
  const k = Math.min(table.length, table[0].length);
  return { key: 'cramersV', name: 'V Craméra', value: Math.sqrt(pearsonChiSquare(table) / (total * (k - 1))) };
}

/** Współczynnik phi dla tabeli 2×2 (ze znakiem): (a·d − b·c) / pierwiastek(iloczyn sum wierszy i kolumn). |phi| = V Craméra. */
export function phiCoefficient(table: Table2x2): EffectSize {
  const [[a, b], [c, d]] = table;
  const value = (a * d - b * c) / Math.sqrt((a + b) * (c + d) * (a + c) * (b + d));
  return { key: 'phi', name: 'phi', value };
}

/** Sumy kwadratów analizy wariancji: między grupami, wewnątrz grup, całkowita. */
export function sumsOfSquares(groups: readonly ArrayLike<number>[]): { between: number; within: number; total: number; n: number; k: number } {
  let n = 0;
  let grand = 0;
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) grand += g[i];
    n += g.length;
  }
  grand /= n;
  let between = 0;
  let within = 0;
  for (const g of groups) {
    const { mean } = meanAndVariance(g);
    between += g.length * (mean - grand) ** 2;
    within += g.length > 1 ? variance(g, 1) * (g.length - 1) : 0;
  }
  return { between, within, total: between + within, n, k: groups.length };
}

/** eta-kwadrat = suma kwadratów między grupami / całkowita suma kwadratów (część rozrzutu „wyjaśniona" grupami). */
export function etaSquared(groups: readonly ArrayLike<number>[]): EffectSize {
  const ss = sumsOfSquares(groups);
  return { key: 'etaSquared', name: 'eta-kwadrat', value: ss.between / ss.total };
}

/** omega-kwadrat = (SS między − (k − 1) × średni kwadrat wewnątrz) / (SS całkowita + średni kwadrat wewnątrz). Mniej obciążona niż eta². */
export function omegaSquared(groups: readonly ArrayLike<number>[]): EffectSize {
  const ss = sumsOfSquares(groups);
  const msWithin = ss.within / (ss.n - ss.k);
  return { key: 'omegaSquared', name: 'omega-kwadrat', value: (ss.between - (ss.k - 1) * msWithin) / (ss.total + msWithin) };
}
