/**
 * Lekcja 8.A6 „Test z dla odsetka” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane są stałe (400 wejść, 102 przycięcia; od ziarna zależy tylko rozmieszczenie kropek na pasku).
 * Czego nie ma w src/stats: z z poprawką na ciągłość i z błędem liczonym z wyniku (zScore) oraz rzeczywisty odsetek
 * fałszywych alarmów testu z (alphaZ) — liczone tu sumą dwumianową, bez losowania.
 */
import { binomialCdf, binomialPmf, binomialSf, normalQuantile, normalSf, sampleBinomial } from '../../stats/dist';
import { binomialTest, proportionZTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

/** Wynik główny: 400 wejść do Tunelu, 102 przycięcia, norma 30%. */
export const ENTRIES = 400;
export const CUTS = 102;
export const REF = 0.3;
/** Zadanie stałe 1: 200 wejść, 48 przycięć. */
export const HAND_N = 200;
export const HAND_K = 48;
/** Przypadek rzadki (krok 4): błąd ładowania sceny, norma 1%, 200 sesji, 5 błędów. */
export const RARE_N = 200;
export const RARE_P0 = 0.01;
export const RARE_K = 5;
/** Notatka analityka (zadanie stałe 2): norma 0,5%, 300 sesji, 4 błędy. */
export const NOTE_N = 300;
export const NOTE_P0 = 0.005;
export const NOTE_K = 4;
/** Zadanie stałe 3 i pułapka 1: norma 1%, liczby sesji do wyboru. */
export const SCAN_P0 = 0.01;
export const SCAN_N_VALUES = Array.from({ length: 40 }, (_, i) => 50 * (i + 1));

export const ALPHA = 0.05;
/** Reguła „dzwon wolno stosować”: oczekiwanych zdarzeń i „nie-zdarzeń” co najmniej tyle. */
export const MIN_EXPECTED = 10;
export const WEEKS = 200_000;
export const SANDBOX_WEEKS = 1000;
export const STREAM_DATA = 1;
export const STREAM_WEEKS = 5;
/** Szerokość osi histogramu symulacji kroku 6: wielokrotność liczby przedziałów szablonu (48), żeby słupki były równe. */
export const SIM_BINS = 48;
export const SIM_AXIS_WIDTH = 96;

/** Granica dwustronna dzwonu przy poziomie 5% (1,96). */
export const Z_CRIT = normalQuantile(1 - ALPHA / 2);

export interface Data {
  /** 400 wejść: 1 = przycięcie, 0 = gładko. */
  entries: number[];
  /** 200 sesji z błędem ładowania sceny (krok 4): 1 = błąd. */
  errors: number[];
}

/** Losowo rozmieszczone zdarzenia: dokładnie k jedynek wśród n pozycji (tasowanie Fishera–Yatesa). */
export function shuffledFlags(n: number, k: number, rng: Rng): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const flags = new Array<number>(n).fill(0);
  for (let i = 0; i < k; i++) flags[idx[i]] = 1;
  return flags;
}

export function lessonData(rng: Rng): Data {
  return { entries: shuffledFlags(ENTRIES, CUTS, rng), errors: shuffledFlags(RARE_N, RARE_K, rng) };
}

export const countOf = (flags: readonly number[]): number => flags.reduce((a, b) => a + b, 0);

// ───────────────────────────── z, p, rzeczywisty odsetek alarmów ─────────────────────────────

export interface ZOut {
  /** Miara z (−∞ / +∞, gdy błąd standardowy wynosi 0). */
  z: number;
  /** Błąd standardowy odsetka. */
  se: number;
  /** Wartość p dwustronnie z dzwonu. */
  p: number;
}

/**
 * Test z dla odsetka. Domyślnie błąd standardowy z wartości odniesienia (świat bez efektu);
 * `seFromResult` liczy go z odsetka z próby (błąd z pułapki 2); `continuity` zmniejsza licznik o 0,5 / n (nie poniżej zera).
 */
export function zScore(k: number, n: number, p0: number, o: { continuity?: boolean; seFromResult?: boolean } = {}): ZOut {
  const phat = k / n;
  const se = o.seFromResult ? Math.sqrt((phat * (1 - phat)) / n) : Math.sqrt((p0 * (1 - p0)) / n);
  let num = phat - p0;
  if (o.continuity) num = Math.sign(num) * Math.max(0, Math.abs(num) - 0.5 / n);
  const z = se === 0 ? (num === 0 ? 0 : num < 0 ? -Infinity : Infinity) : num / se;
  return { z, se, p: Math.min(1, 2 * normalSf(Math.abs(z))) };
}

/** Wartość p testu dokładnego (dwustronnie, reguła „słupki nie wyższe niż zaobserwowany”). */
export const exactP = (k: number, n: number, p0: number): number => binomialTest(k, n, p0).pValue;

/** Dzwon w liczbach zdarzeń: środek n × p0 i odchylenie √(n × p0 × (1 − p0)) (3.19). */
export const centre = (n: number, p0: number): number => n * p0;
export const spread = (n: number, p0: number): number => Math.sqrt(n * p0 * (1 - p0));

export interface Alpha {
  up: number;
  down: number;
}

/**
 * Rzeczywisty odsetek fałszywych alarmów testu z (|z| ≥ 1,96) w świecie, w którym norma jest prawdziwa:
 * suma szans dwumianowych po wynikach, które dałyby alarm — osobno „w górę” i „w dół”. Bez losowania.
 */
export function alphaZ(n: number, p0: number, continuity = false): Alpha {
  const zAt = (k: number): number => zScore(k, n, p0, { continuity }).z;
  const eps = 1e-12;
  const up = firstAlarmUp(n, p0, continuity);
  let lastDown = -1;
  for (let k = n; k >= 0; k--) if (zAt(k) <= -Z_CRIT + eps) { lastDown = k; break; }
  return { up: up < 0 ? 0 : binomialSf(up - 1, n, p0), down: lastDown < 0 ? 0 : binomialCdf(lastDown, n, p0) };
}

/** Strona alarmu testu z przy k zdarzeniach: 1 = w górę (z ≥ 1,96), −1 = w dół (z ≤ −1,96), 0 = brak alarmu. */
export function alarmSide(k: number, n: number, p0: number, continuity = false): -1 | 0 | 1 {
  if (k < 0 || k > n) return 0;
  const z = zScore(k, n, p0, { continuity }).z;
  return z >= Z_CRIT - 1e-12 ? 1 : z <= -Z_CRIT + 1e-12 ? -1 : 0;
}

/** Najmniejsza liczba zdarzeń, przy której test z alarmuje w górę (z ≥ 1,96); −1, gdy żadna. */
export function firstAlarmUp(n: number, p0: number, continuity = false): number {
  for (let k = 0; k <= n; k++) if (zScore(k, n, p0, { continuity }).z >= Z_CRIT - 1e-12) return k;
  return -1;
}

/** Najmniejsza liczba prób, przy której 0 zdarzeń daje z ≤ −1,96, czyli spadek w ogóle da się wykryć (wartość dokładna, nie z siatki). */
export function minNForDown(p0: number): number {
  let n = 1;
  while (!canAlarmDown(n, p0)) n++;
  return n;
}

/** Największa różnica między słupkiem a dzwonem, jako ułamek wysokości najwyższego słupka (w zakresie osi świata). */
export function bellGap(n: number, p0: number): number {
  const mu = centre(n, p0);
  const sd = spread(n, p0);
  const w = worldOf(n, p0, 0);
  let gap = 0;
  let top = 0;
  for (let x = Math.max(w.lo, 0); x <= w.hi; x++) {
    const pm = pmfAt(x, n, p0);
    top = Math.max(top, pm);
    gap = Math.max(gap, Math.abs(pm - Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI))));
  }
  return gap / top;
}

/** Czy przy normie p0 i n próbach w ogóle da się wykryć spadek (0 zdarzeń daje z ≤ −1,96)? */
export const canAlarmDown = (n: number, p0: number): boolean => zScore(0, n, p0).z <= -Z_CRIT + 1e-12;

// ───────────────────────────── świat bez efektu: słupki i dzwon ─────────────────────────────

/** Opis świata pokazywanego na scenie (trafia do TestResult.details). */
export interface World {
  n: number;
  p0: number;
  k: number;
  /** Najmniejsza i największa liczba zdarzeń na osi (cała, ze słupkami o szansie 0 poza 0…n). */
  lo: number;
  hi: number;
}

/**
 * Zakres osi: środek ± 4,3 odchylenia, nie więcej niż dwie jednostki poniżej zera (dzwon ma wyraźnie wychodzić poniżej zera),
 * z miejscem na wynik i co najmniej 9 słupków. `width` — gdy podane, zakres zostaje poszerzony do tej szerokości
 * (symulacja kroku 6 wymaga szerokości będącej wielokrotnością 48).
 */
export function worldOf(n: number, p0: number, k: number, width?: number): World {
  const mu = centre(n, p0);
  const sd = spread(n, p0);
  let lo = Math.max(Math.floor(mu - 4.3 * sd), -2);
  let hi = Math.max(Math.ceil(mu + 4.3 * sd), k, lo + 8);
  lo = Math.min(lo, k);
  if (width !== undefined) {
    const mid = (lo + hi) / 2;
    lo = Math.floor(mid - (width - 1) / 2);
    hi = lo + width - 1;
  }
  return { n, p0, k, lo, hi };
}

/** Wynik testu z na (k, n, p0) z opisem świata w `details.world`. */
export function zResult(k: number, n: number, p0: number, width?: number): TestResult {
  const r = proportionZTest(k, n, p0);
  return { ...r, details: { ...r.details, world: worldOf(n, p0, k, width), exact: exactP(k, n, p0) } };
}

export const worldIn = (r: TestResult): World => (r.details as { world: World }).world;
export const exactIn = (r: TestResult): number => (r.details as { exact: number }).exact;

/** Liczby słupków dwumianowego (0…n; poza tym zakresem szansa 0). */
/** Tablice szans i dystrybuanty dwumianowego (n; p0) — liczone raz (pamięć podręczna kilku ostatnich), bo scena woła je w każdej klatce. */
const TABLE_MAX_N = 20_000;
const tables = new Map<string, { pmf: Float64Array; cdf: Float64Array }>();
function tableOf(n: number, p0: number): { pmf: Float64Array; cdf: Float64Array } {
  const key = `${n}|${p0}`;
  let t = tables.get(key);
  if (!t) {
    const pmf = new Float64Array(n + 1);
    const cdf = new Float64Array(n + 1);
    let acc = 0;
    for (let x = 0; x <= n; x++) {
      pmf[x] = binomialPmf(x, n, p0);
      acc += pmf[x];
      cdf[x] = acc;
    }
    if (tables.size >= 8) tables.delete(tables.keys().next().value as string);
    t = { pmf, cdf };
    tables.set(key, t);
  }
  return t;
}

/** Szansa dokładnie x zdarzeń (poza 0…n szansa 0). */
export const pmfAt = (x: number, n: number, p0: number): number => (x < 0 || x > n ? 0 : n <= TABLE_MAX_N ? tableOf(n, p0).pmf[x] : binomialPmf(x, n, p0));

/** Czy liczba zdarzeń x jest co najmniej tak skrajna jak k w teście dokładnym („słupki nie wyższe”; tolerancja jak w scipy). */
export const exactExtreme = (x: number, k: number, n: number, p0: number): boolean => x >= 0 && x <= n && pmfAt(x, n, p0) <= pmfAt(k, n, p0) * (1 + 1e-7);

/** Jeden tydzień: liczba przycięć wśród n wejść przy szansie p0. */
export function drawWeek(rng: Rng, n = ENTRIES, p0 = REF): number {
  if (n > TABLE_MAX_N) return sampleBinomial(rng, n, p0);
  // odwracanie dystrybuanty z tablicy: jedno losowanie i szukanie połówkowe (200 000 tygodni w ułamku sekundy)
  const cdf = tableOf(n, p0).cdf;
  const u = rng.float() * cdf[n];
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] >= u) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Czy liczba zdarzeń x jest co najmniej tak skrajna jak k wg symetrycznej reguły „tak samo daleko od środka”. */
export const symmetricExtreme = (x: number, k: number, n: number, p0: number): boolean => Math.abs(x - centre(n, p0)) >= Math.abs(k - centre(n, p0)) - 1e-9;

/** Wartość p z rachunku ze słupków według reguły „tak samo daleko od środka” (odpowiednik symulacji z kroku 6). */
export function symmetricP(k: number, n: number, p0: number): number {
  let p = 0;
  for (let x = 0; x <= n; x++) if (symmetricExtreme(x, k, n, p0)) p += pmfAt(x, n, p0);
  return Math.min(1, p);
}

/** Od jakiej liczby zdarzeń w górę test dokładny („słupki nie wyższe”) liczy wyniki za skrajne po drugiej stronie środka niż k. */
export function exactMirrorFrom(k: number, n: number, p0: number): number {
  const mid = Math.ceil(centre(n, p0));
  for (let x = mid; x <= n; x++) if (exactExtreme(x, k, n, p0) && x > centre(n, p0)) return x;
  return n + 1;
}
