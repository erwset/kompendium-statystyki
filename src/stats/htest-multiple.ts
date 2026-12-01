/**
 * Wiele porównań naraz (lekcja 7.8): poprawki wartości p, gdy testujemy wiele hipotez (np. 60 stref).
 * Każda funkcja zwraca poprawione wartości p, decyzje przy progu alfa i tabelę kroków (wiersz na każdą wartość p,
 * w kolejności od najmniejszej) — do pokazania algorytmu krok po kroku.
 *
 * SPIS FUNKCJI
 *   adjustBonferroni(pValues, alpha?)          Bonferroni: p × liczba testów (kontrola szansy choćby jednego fałszywego alarmu)
 *   adjustHolm(pValues, alpha?)                Holm: progi stopniowane, od najmniejszego p; mocniejszy niż Bonferroni, ta sama gwarancja
 *   adjustBenjaminiHochberg(pValues, alpha?)   Benjamini–Hochberg: kontrola odsetka fałszywych odkryć (FDR)
 *   adjustPValues(pValues, method, alpha?)     to samo po nazwie metody: 'bonferroni' | 'holm' | 'bh' | 'none'
 *
 * Zgodność: poprawione p jak statsmodels.stats.multitest.multipletests (bonferroni, holm, fdr_bh)
 * i scipy.stats.false_discovery_control(ps, method='bh'). Kolejność wyników = kolejność wejścia.
 */

export type AdjustMethod = 'bonferroni' | 'holm' | 'bh' | 'none';

export interface AdjustRow {
  /** Pozycja w danych wejściowych. */
  index: number;
  /** Miejsce w szeregu od najmniejszego p (1 = najmniejsze). */
  rank: number;
  pValue: number;
  /** Próg, z którym porównujemy surowe p w tej metodzie (np. alfa / (m − miejsce + 1) u Holma). */
  threshold: number;
  adjusted: number;
  rejected: boolean;
}

export interface AdjustResult {
  method: AdjustMethod;
  alpha: number;
  /** Poprawione wartości p w kolejności wejścia. */
  adjusted: number[];
  /** Czy odrzucamy hipotezę (poprawione p ≤ alfa), w kolejności wejścia. */
  rejected: boolean[];
  /** Wiersze w kolejności od najmniejszego p. */
  rows: AdjustRow[];
  /** Liczba odrzuconych hipotez. */
  discoveries: number;
}

function check(pValues: ArrayLike<number>, alpha: number, where: string): void {
  if (!(alpha > 0 && alpha < 1)) throw new Error(`${where}: alfa musi leżeć w (0, 1), dostałem ${alpha}`);
  for (let i = 0; i < pValues.length; i++) {
    if (!(pValues[i] >= 0 && pValues[i] <= 1)) throw new Error(`${where}: wartość p nr ${i} spoza [0, 1]: ${pValues[i]}`);
  }
}

/** Numery wartości p w kolejności od najmniejszej (przy równych — w kolejności wejścia). */
function ascendingOrder(pValues: ArrayLike<number>): number[] {
  return Array.from({ length: pValues.length }, (_, i) => i).sort((i, j) => pValues[i] - pValues[j] || i - j);
}

function finish(method: AdjustMethod, alpha: number, pValues: ArrayLike<number>, order: number[], adjustedSorted: number[], thresholds: number[]): AdjustResult {
  const m = pValues.length;
  const adjusted = new Array<number>(m);
  const rejected = new Array<boolean>(m);
  const rows: AdjustRow[] = [];
  for (let r = 0; r < m; r++) {
    const i = order[r];
    adjusted[i] = adjustedSorted[r];
    rejected[i] = adjustedSorted[r] <= alpha;
    rows.push({ index: i, rank: r + 1, pValue: pValues[i], threshold: thresholds[r], adjusted: adjustedSorted[r], rejected: rejected[i] });
  }
  return { method, alpha, adjusted, rejected, rows, discoveries: rejected.filter(Boolean).length };
}

/**
 * Bonferroni: poprawione p = min(1, p × m), m = liczba testów. Równoważnie: porównaj surowe p z alfa / m.
 * Gwarantuje, że szansa CHOĆBY JEDNEGO fałszywego alarmu wśród m testów ≤ alfa.
 */
export function adjustBonferroni(pValues: ArrayLike<number>, alpha = 0.05): AdjustResult {
  check(pValues, alpha, 'adjustBonferroni');
  const m = pValues.length;
  const order = ascendingOrder(pValues);
  return finish('bonferroni', alpha, pValues, order, order.map((i) => Math.min(1, pValues[i] * m)), order.map(() => alpha / m));
}

/**
 * Holm (krok w dół):
 *   1. ustaw p od najmniejszego; i-te (od 1) porównuj z progiem alfa / (m − i + 1),
 *   2. odrzucaj po kolei, aż pierwsze p przekroczy swój próg — wtedy stop (dalsze zostają),
 *   3. poprawione p(i) = największa z wartości min(1, (m − j + 1) × p(j)) dla j ≤ i (żeby nie malały).
 */
export function adjustHolm(pValues: ArrayLike<number>, alpha = 0.05): AdjustResult {
  check(pValues, alpha, 'adjustHolm');
  const m = pValues.length;
  const order = ascendingOrder(pValues);
  const adjusted: number[] = [];
  let running = 0;
  order.forEach((i, r) => {
    running = Math.max(running, Math.min(1, (m - r) * pValues[i]));
    adjusted.push(running);
  });
  return finish('holm', alpha, pValues, order, adjusted, order.map((_, r) => alpha / (m - r)));
}

/**
 * Benjamini–Hochberg:
 *   1. ustaw p od najmniejszego; i-te porównuj z progiem i × alfa / m,
 *   2. znajdź NAJWIĘKSZE i, dla którego p(i) ≤ próg — odrzuć to i wszystkie mniejsze (nawet jeśli któreś było nad swoim progiem),
 *   3. poprawione p(i) = najmniejsza z wartości min(1, p(j) × m / j) dla j ≥ i.
 * Kontroluje oczekiwany ODSETEK fałszywych odkryć wśród odrzuconych (FDR) ≤ alfa (dla niezależnych testów).
 */
export function adjustBenjaminiHochberg(pValues: ArrayLike<number>, alpha = 0.05): AdjustResult {
  check(pValues, alpha, 'adjustBenjaminiHochberg');
  const m = pValues.length;
  const order = ascendingOrder(pValues);
  const adjusted = new Array<number>(m);
  let running = 1;
  for (let r = m - 1; r >= 0; r--) {
    running = Math.min(running, (pValues[order[r]] * m) / (r + 1));
    adjusted[r] = Math.min(1, running);
  }
  return finish('bh', alpha, pValues, order, adjusted, order.map((_, r) => ((r + 1) * alpha) / m));
}

/** Poprawka po nazwie metody; 'none' zwraca surowe p (do porównania „bez poprawki"). */
export function adjustPValues(pValues: ArrayLike<number>, method: AdjustMethod, alpha = 0.05): AdjustResult {
  if (method === 'bonferroni') return adjustBonferroni(pValues, alpha);
  if (method === 'holm') return adjustHolm(pValues, alpha);
  if (method === 'bh') return adjustBenjaminiHochberg(pValues, alpha);
  if (method === 'none') {
    check(pValues, alpha, 'adjustPValues');
    const order = ascendingOrder(pValues);
    return finish('none', alpha, pValues, order, order.map((i) => pValues[i]), order.map(() => alpha));
  }
  throw new Error(`adjustPValues: nieznana metoda ${String(method)}`);
}
