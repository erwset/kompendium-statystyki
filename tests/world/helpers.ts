/** Drobne rachunki do testów świata — liczone lokalnie, niezależnie od src/stats/describe.ts. */

export function mean(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
}

/** Odchylenie standardowe z dzieleniem przez n − 1. */
export function sd(xs: ArrayLike<number>): number {
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) * (xs[i] - m);
  return Math.sqrt(s / (xs.length - 1));
}

/** Skośność: dodatnia = długi ogon w prawo. */
export function skewness(xs: ArrayLike<number>): number {
  const m = mean(xs);
  let s2 = 0;
  let s3 = 0;
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i] - m;
    s2 += d * d;
    s3 += d * d * d;
  }
  const n = xs.length;
  return s3 / n / Math.pow(s2 / n, 1.5);
}

export function median(xs: ArrayLike<number>): number {
  const a = Array.from(xs).sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 === 1 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

/** Odsetek jedynek w tablicy tak/nie. */
export function share(flags: ArrayLike<number>): number {
  return mean(flags);
}

/** Błąd standardowy odsetka: pierwiastek z p × (1 − p) / n. */
export function seShare(p: number, n: number): number {
  return Math.sqrt((p * (1 - p)) / n);
}
