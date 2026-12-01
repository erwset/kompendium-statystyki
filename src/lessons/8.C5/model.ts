/**
 * Lekcja 8.C5 „Test McNemara” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (tabela zmian 30 / 38 / 18 / 314 ze specyfikacji); od ziarna zależy tylko układ klocków-graczy
 * na początku, odpowiednik symulacyjny, piaskownica i światy zadania 3. Wiersz tabeli zmian = stan PRZED, kolumna = stan PO:
 *   tak → tak (`both`), tak → nie (`gone`), nie → tak (`fresh`), nie → nie (`neither`).
 * Świat do piaskownicy i pokazów: mieszanka „stałych” graczy (jedna wspólna skłonność w obu tygodniach) i „zmiennych”
 * (niezależnie w każdym tygodniu); świat zadania 3: skłonność każdego gracza z rozkładu gamma o kształcie 0,5.
 */
import { binomialCdf, binomialPmf, normalQuantile, normalSf, sampleBinomial } from '../../stats/dist';
import { mcNemarTest, twoProportionZTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const BUILD = '1.5';
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const HALF = 0.5;
/** Odpowiednik symulacyjny: tyle razy „zmiany po pół na pół”. */
export const RESAMPLES = 20_000;
/** Dla tylu zmian i mniej alarm liczymy dokładnie; wyżej chi-kwadrat z poprawką (różnica poniżej 0,001 przy takich liczbach). */
export const EXACT_MAX_CHANGES = 700;

export const STREAM_DATA = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 7;
export const STREAM_DAYS = 11;

export interface Cells {
  both: number;
  gone: number;
  fresh: number;
  neither: number;
}

/** Dane lekcji: 400 stałych graczy, awaria tak/nie w tygodniu przed i po buildzie. */
export const LESSON_CELLS: Cells = { both: 30, gone: 38, fresh: 18, neither: 314 };
export const total = (t: Cells): number => t.both + t.gone + t.fresh + t.neither;
export const yesBefore = (t: Cells): number => t.both + t.gone;
export const yesAfter = (t: Cells): number => t.both + t.fresh;
export const changes = (t: Cells): number => t.gone + t.fresh;
export const N_PLAYERS = total(LESSON_CELLS);
export const N_CHANGES = changes(LESSON_CELLS);

/** Kody graczy: 0 tak→tak, 1 tak→nie, 2 nie→tak, 3 nie→nie. */
export interface Data {
  players: number[];
}

export function lessonData(rng: Rng): Data {
  const t = LESSON_CELLS;
  const codes = [...Array(t.both).fill(0), ...Array(t.gone).fill(1), ...Array(t.fresh).fill(2), ...Array(t.neither).fill(3)] as number[];
  return { players: rng.shuffle(codes) };
}

export function cellsOf(players: ArrayLike<number>): Cells {
  const c: Cells = { both: 0, gone: 0, fresh: 0, neither: 0 };
  for (let i = 0; i < players.length; i++) {
    const k = players[i];
    if (k === 0) c.both++;
    else if (k === 1) c.gone++;
    else if (k === 2) c.fresh++;
    else c.neither++;
  }
  return c;
}

export const tableOf = (t: Cells): [[number, number], [number, number]] => [[t.both, t.gone], [t.fresh, t.neither]];

/** Test karty: McNemar dokładny; miara = mniejsza z dwóch liczb zmian. */
export const mcnemar = (d: Data): TestResult => mcNemarTest(tableOf(cellsOf(d.players)), { exact: true });
export const mcnemarChi = (t: Cells, correction: boolean): TestResult => mcNemarTest(tableOf(t), { exact: false, correction });
/** Test dwóch odsetków z 8.B10 (zły tu): odsetek „przed” kontra odsetek „po”, jakby to były różne grupy graczy. */
export const groupsTest = (t: Cells): TestResult => twoProportionZTest(yesBefore(t), total(t), yesAfter(t), total(t));

// ───────────────────────────── rachunek dwumianowy ─────────────────────────────

/** Szansa co najwyżej k zmian „nie → tak” wśród m zmian w świecie bez efektu. */
export const lowerTail = (k: number, m: number): number => binomialCdf(k, m, HALF);
/** Liczba układów z dokładnie k zmianami w jedną stronę wśród m: kombinacje m po k. */
export const arrangements = (k: number, m: number): number => Math.round(binomialPmf(k, m, HALF) * 2 ** m);

/** Wartość p dokładna dwustronna: 2 × szansa co najwyżej min(b, c) zmian; bez zmian p = 1. */
export function exactP(gone: number, fresh: number): number {
  const m = gone + fresh;
  return m === 0 ? 1 : Math.min(1, 2 * lowerTail(Math.min(gone, fresh), m));
}

/** Chi-kwadrat McNemara: (|b − c| − poprawka)² / (b + c); poprawka 1 albo 0 (nie schodzi poniżej zera). */
export function chiStat(gone: number, fresh: number, correction: boolean): number {
  const m = gone + fresh;
  return m === 0 ? 0 : Math.max(0, Math.abs(gone - fresh) - (correction ? 1 : 0)) ** 2 / m;
}

const Z_95 = normalQuantile((1 + LEVEL) / 2);

export interface Change {
  /** (nie→tak − tak→nie) / wszyscy, ułamek. */
  delta: number;
  /** Błąd standardowy dla par, ułamek. */
  se: number;
  lower: number;
  upper: number;
}

/** Zmiana odsetka z przedziałem dla par: błąd = pierwiastek(b + c − (b − c)² / n) / n. */
export function changeOf(t: Cells): Change {
  const n = total(t);
  const m = changes(t);
  const diff = t.gone - t.fresh;
  const delta = (t.fresh - t.gone) / n;
  const se = Math.sqrt(Math.max(0, m - (diff * diff) / n)) / n;
  return { delta, se, lower: delta - Z_95 * se, upper: delta + Z_95 * se };
}
export const Z_TEXT = Z_95;

export interface GroupsNumbers {
  /** Wspólny odsetek: (awarie przed + awarie po) / (gracze przed + gracze po). */
  pooled: number;
  /** Błąd standardowy różnicy odsetków dla dwóch różnych grup: pierwiastek z (wspólny × (1 − wspólny) × 2 / wszyscy). */
  se: number;
  /** Różnica odsetków „po − przed” (ułamek). */
  diff: number;
  z: number;
  p: number;
}

/** Rachunek testu dwóch odsetków (zły tu) rozpisany na liczby pośrednie; przy zerowym błędzie z = 0 i p = 1. */
export function groupsNumbers(t: Cells): GroupsNumbers {
  const n = total(t);
  const pooled = (yesBefore(t) + yesAfter(t)) / (2 * n);
  const se = Math.sqrt((pooled * (1 - pooled) * 2) / n);
  const diff = (yesAfter(t) - yesBefore(t)) / n;
  const z = se > 0 ? diff / se : 0;
  return { pooled, se, diff, z, p: se > 0 ? Math.min(1, 2 * normalSf(Math.abs(z))) : 1 };
}

// ───────────────────────────── alarmy testów (do światów) ─────────────────────────────

const critMemo = new Map<number, number>();
/** Największe k, dla którego dokładne p (2 × szansa co najwyżej k z m) jest poniżej progu; −1, gdy żadne. */
export function critical(m: number): number {
  let k = critMemo.get(m);
  if (k !== undefined) return k;
  k = -1;
  let pmf = HALF ** m;
  let cdf = 0;
  for (let i = 0; i <= m / 2; i++) {
    cdf += pmf;
    if (2 * cdf < ALPHA) k = i;
    else break;
    pmf = (pmf * (m - i)) / (i + 1);
  }
  critMemo.set(m, k);
  return k;
}

/** Czy test McNemara alarmuje (p < próg): dokładnie do EXACT_MAX_CHANGES zmian, wyżej chi-kwadrat z poprawką. */
export function mcnemarAlarm(gone: number, fresh: number): boolean {
  const m = gone + fresh;
  if (m === 0) return false;
  if (m <= EXACT_MAX_CHANGES) return Math.min(gone, fresh) <= critical(m);
  return normalSf(Math.sqrt(chiStat(gone, fresh, true))) * 2 < ALPHA;
}

/** Czy test dwóch odsetków alarmuje (p < próg) dla tabeli zmian. */
export function groupsAlarm(t: Cells): boolean {
  const n = total(t);
  const pooled = (yesBefore(t) + yesAfter(t)) / (2 * n);
  const se = Math.sqrt((pooled * (1 - pooled) * 2) / n);
  if (!(se > 0)) return false;
  return 2 * normalSf(Math.abs((t.fresh - t.gone) / n / se)) < ALPHA;
}

// ───────────────────────────── świat do piaskownicy: stali i zmienni gracze ─────────────────────────────

export interface World {
  n: number;
  /** Odsetek graczy z awarią w tygodniu przed (ułamek). */
  before: number;
  /** Prawdziwa zmiana odsetka (ułamek, ujemna = mniej awarii). */
  delta: number;
  /** Udział „stałych” graczy 0…1: ich awarie trzymają się gracza, u pozostałych tydzień jest niezależny. */
  steady: number;
  /** Brakujące dni w oknie „po” (okno „przed” ma pełny tydzień). */
  missing: number;
}

export const WEEK_DAYS = 7;
/** Szansa awarii w oknie „po”: zmiana odsetka z dopasowaniem do skróconego okna (stałe ryzyko dzienne). */
export function afterRate(w: Pick<World, 'before' | 'delta' | 'missing'>): number {
  const weekly = Math.min(0.999, Math.max(0.001, w.before + w.delta));
  return 1 - (1 - weekly) ** ((WEEK_DAYS - w.missing) / WEEK_DAYS);
}

/** Szanse czterech pól tabeli zmian: [tak→tak, tak→nie, nie→tak, nie→nie]. */
export function cellProbs(w: World): [number, number, number, number] {
  const q0 = w.before;
  const q1 = afterRate(w);
  const s = w.steady;
  const both = s * Math.min(q0, q1) + (1 - s) * q0 * q1;
  const gone = s * Math.max(q0 - q1, 0) + (1 - s) * q0 * (1 - q1);
  const fresh = s * Math.max(q1 - q0, 0) + (1 - s) * (1 - q0) * q1;
  return [both, gone, fresh, Math.max(0, 1 - both - gone - fresh)];
}

/** Wielomian z czterech pól przez kolejne rozkłady dwumianowe (liczby losowe tylko z `rng`). */
export function drawCells(rng: Rng, n: number, probs: readonly number[]): Cells {
  const out: number[] = [];
  let left = n;
  let rest = 1;
  for (let i = 0; i < 3; i++) {
    const k = left > 0 && rest > 1e-12 ? sampleBinomial(rng, left, Math.min(1, Math.max(0, probs[i] / rest))) : 0;
    out.push(k);
    left -= k;
    rest -= probs[i];
  }
  out.push(left);
  return { both: out[0], gone: out[1], fresh: out[2], neither: out[3] };
}

export const drawWorld = (rng: Rng, w: World): Cells => drawCells(rng, w.n, cellProbs(w));

export const WORLDS = 1000;

/** Odsetki alarmów obu testów w `worlds` światach o zadanych ustawieniach. */
export function worldRates(rng: Rng, w: World, worlds: number): { mcnemar: number; groups: number } {
  const probs = cellProbs(w);
  let a = 0;
  let g = 0;
  for (let i = 0; i < worlds; i++) {
    const t = drawCells(rng, w.n, probs);
    if (mcnemarAlarm(t.gone, t.fresh)) a++;
    if (groupsAlarm(t)) g++;
  }
  return { mcnemar: a / worlds, groups: g / worlds };
}

// ───────────────────────────── pułapka 1: ile graczy ma awarię w obu tygodniach ─────────────────────────────

/** Tabela o tych samych brzegach co dane lekcji (68 przed, 48 po), ale z `both` graczami z awarią w obu tygodniach. */
export function withOverlap(both: number): Cells {
  const t = LESSON_CELLS;
  return { both, gone: yesBefore(t) - both, fresh: yesAfter(t) - both, neither: total(t) - yesBefore(t) - yesAfter(t) + both };
}
export const OVERLAP_VALUES = [0, 4, 8, 15, 22, 30, 38, 48];
/** Tylu graczy miałoby awarię w obu tygodniach, gdyby tydzień „po” był niezależny od „przed”: przed × po / wszyscy. */
export const expectedOverlap = (): number => (yesBefore(LESSON_CELLS) * yesAfter(LESSON_CELLS)) / N_PLAYERS;

// ───────────────────────────── pułapka 2: liczenie po sesjach ─────────────────────────────

export const SESSION_VALUES = [1, 2, 4, 6, 8, 10];
export const SESSIONS_DEFAULT = 8;
/** Każdy gracz „występuje” k razy z tym samym wynikiem (sesje jednego gracza nie są niezależne). */
export const replicated = (t: Cells, k: number): Cells => ({ both: t.both * k, gone: t.gone * k, fresh: t.fresh * k, neither: t.neither * k });

// ───────────────────────────── zadanie 3: brakujące dni w oknie „po” ─────────────────────────────

export const DAYS_VALUES = [0, 1, 2, 3, 4];
export const DAYS_EXPECTED = 2;
export const DAYS_THRESHOLD = 0.2;
export const DAYS_WORLDS = 3000;
export const DAYS_PLAYERS = 400;
export const WEEKLY_SHARE = 0.17;
export const GAMMA_SHAPE = 0.5;
/** Skala gamma tak, żeby tygodniowy odsetek graczy z awarią wyniósł WEEKLY_SHARE: 1 − (1 + 7 × skala)^(−kształt) = odsetek. */
export const GAMMA_SCALE = ((1 - WEEKLY_SHARE) ** (-1 / GAMMA_SHAPE) - 1) / WEEK_DAYS;

/** Szanse pól dla gracza o skłonności z gamma: tydzień „przed” i okno „po” skrócone o `missing` dni, build bez efektu. */
export function daysProbs(missing: number): [number, number, number, number] {
  const f = (days: number): number => (1 + GAMMA_SCALE * days) ** -GAMMA_SHAPE;
  const w = WEEK_DAYS - missing;
  const neither = f(WEEK_DAYS + w);
  const gone = f(w) - neither;
  const fresh = f(WEEK_DAYS) - neither;
  return [1 - gone - fresh - neither, gone, fresh, neither];
}

/** Odsetek alarmów McNemara dla każdej liczby brakujących dni (światy liczone kolejno z jednego strumienia). */
export function daysRates(rng: Rng, worlds = DAYS_WORLDS): number[] {
  return DAYS_VALUES.map((k) => {
    const p = daysProbs(k);
    let hits = 0;
    for (let i = 0; i < worlds; i++) {
      const t = drawCells(rng, DAYS_PLAYERS, p);
      if (mcnemarAlarm(t.gone, t.fresh)) hits++;
    }
    return hits / worlds;
  });
}

const logFact = (() => {
  const f = new Float64Array(DAYS_PLAYERS + 1);
  for (let i = 1; i <= DAYS_PLAYERS; i++) f[i] = f[i - 1] + Math.log(i);
  return f;
})();

/** Dokładny odsetek alarmów (suma po wszystkich możliwych liczbach zmian) — „prawda”, do której zmierza symulacja. */
export function daysExactRate(missing: number): number {
  const [, pg, pf, pn] = daysProbs(missing);
  const n = DAYS_PLAYERS;
  const lg = Math.log(pg);
  const lf = Math.log(pf);
  const lr = Math.log(1 - pg - pf);
  void pn;
  let sum = 0;
  for (let b = 0; b <= n; b++) {
    for (let c = 0; c <= n - b; c++) {
      if (!mcnemarAlarm(b, c)) continue;
      sum += Math.exp(logFact[n] - logFact[b] - logFact[c] - logFact[n - b - c] + b * lg + c * lf + (n - b - c) * lr);
    }
  }
  return sum;
}
