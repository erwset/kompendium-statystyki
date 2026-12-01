/**
 * Lekcja 5.8 — model: próbki pozycji z 20 sesji, flaga „w Arenie”, udział sesji z rozkładu beta.
 * Bez tekstów. Wszystkie liczby lekcji pochodzą stąd albo z `src/stats/sampling.ts`.
 *
 * Model (specyfikacja „Dane”): udział sesji ~ beta(a, b) przy średniej 30% i a + b = 1 / korelacja − 1;
 * każda próbka sesji jest w Arenie z szansą równą udziałowi sesji (bez zależności w czasie).
 * Wtedy korelacja wewnątrzgrupowa = wariancja udziałów / wariancja próbki = 0,042 / 0,21 = 0,20 (dokładnie).
 */
import type { Env } from '../../engine/types';
import { designEffect, effectiveSampleSize } from '../../stats/sampling';
import { sampleBeta, sampleBinomial } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { zoneBox, type Box3, type ZoneId } from '../../world';

export const P_ARENA = 0.3;
export const ICC = 0.2;
export const SESSIONS = 20;
export const PER_SESSION = 500;
export const TOTAL = SESSIONS * PER_SESSION;
export const INTERVAL_S = 1.2;
export const MINUTES = (PER_SESSION * INTERVAL_S) / 60;
export const SHOWN_PER_SESSION = 100;
export const SHOWN_SESSIONS = 20;
export const REPS = 1000;
/** Podziały tego samego budżetu 10 000 próbek: liczba sesji (próbek w sesji = budżet / sesje). */
export const SPLITS = [20, 100, 1000, 10000] as const;
export const DEFAULT_SPLIT = 100;
/** Ziarno domyślne: 3 000 / 10 000 próbek w Arenie, trzy wyraźne smugi (≥ 75%, ≤ 5%, ok. 50%). */
export const DEFAULT_SEED_58 = 546;

export const STREAM_SHARE = 1;
export const STREAM_FLAG = 2;
export const STREAM_POS = 3;
export const STREAM_SIM = 4;
export const STREAM_CMP = 5;

export const STEP_ORDER = ['stopnie', 'kolega', 'symulacja', 'podobne', 'efekt', 'efektywna', 'budzet', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Wariancja pojedynczej próbki (0/1) = udział × (1 − udział). */
export const sampleVariance = (p: number = P_ARENA): number => p * (1 - p);
/** Wariancja udziałów między sesjami w modelu = korelacja × wariancja próbki. */
export const shareVariance = (icc: number = ICC, p: number = P_ARENA): number => icc * sampleVariance(p);
/** Parametry beta przy średniej p i korelacji icc (a + b = 1 / icc − 1); icc = 0 → udział stały. */
export function betaParams(icc: number, p: number = P_ARENA): { a: number; b: number } | null {
  if (icc <= 0) return null;
  const ab = 1 / icc - 1;
  return { a: p * ab, b: (1 - p) * ab };
}
export const deffOf = (m: number, icc: number = ICC): number => designEffect(icc, m).deff;
export const effOf = (n: number, m: number, icc: number = ICC): number => effectiveSampleSize(n, deffOf(m, icc)).effective;
/** Błąd naiwny w punktach procentowych: pierwiastek z (udział × (1 − udział) / liczba próbek) × 100. */
export const naiveSePts = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n) * 100;
/** Prawdziwy błąd modelu (punkty procentowe) — z wariancji średniej przy losowaniu sesji. */
export const trueSePts = (S: number, m: number, icc: number = ICC, p: number = P_ARENA): number =>
  Math.sqrt((shareVariance(icc, p) + (sampleVariance(p) - shareVariance(icc, p)) / m) / S) * 100;

/** Zaokrąglenie do d miejsc (liczby pokazywane w rachunku liczymy z pokazanych). */
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Prawdziwy błąd liczony z pokazanych liczb: błąd naiwny (3 miejsca) × pierwiastek z efektu (3 miejsca). */
export const correctedSe = (naive: number, deff: number): number => round(naive, 3) * round(Math.sqrt(deff), 3);

export interface ShownSession {
  /** Strefa, w której sesja spędza czas poza Areną. */
  home: ZoneId;
  /** Flagi pokazanych próbek: 1 = w Arenie. */
  flags: number[];
  /** Położenie pokazanych próbek na podłodze: x, z na zmianę. */
  xz: number[];
}
export interface Study {
  m: number;
  icc: number;
  shares: number[];
  counts: number[];
  shown: ShownSession[];
}

const HOMES: ZoneId[] = ['hol', 'galeria', 'warsztat', 'taras', 'tunel'];
const ARENA_BOX: Box3 = zoneBox('arena');
const clampIn = (v: number, lo: number, hi: number, margin: number): number => Math.min(hi - margin, Math.max(lo + margin, v));
function spot(rng: Rng, b: Box3, margin: number): [number, number] {
  return [b.min[0] + margin + rng.float() * (b.max[0] - b.min[0] - 2 * margin), b.min[2] + margin + rng.float() * (b.max[2] - b.min[2] - 2 * margin)];
}

/** Udział jednej sesji z rozkładu beta (stały przy korelacji 0). */
export function drawShare(rng: Rng, icc: number, p: number = P_ARENA): number {
  const ab = betaParams(icc, p);
  return ab ? sampleBeta(rng, ab.a, ab.b) : p;
}

/**
 * Jedno badanie: S sesji po m próbek. Pierwsze 20 sesji losuje każdą próbkę osobno (do sceny),
 * pozostałe — od razu liczbę próbek w Arenie (dwumianowy; ten sam rozkład).
 */
export function drawStudy(env: Env, S: number = SESSIONS, m: number = PER_SESSION, icc: number = ICC): Study {
  const rShare = env.rng(STREAM_SHARE);
  const rFlag = env.rng(STREAM_FLAG);
  const rPos = env.rng(STREAM_POS);
  const shares: number[] = [];
  const counts: number[] = [];
  const shown: ShownSession[] = [];
  const show = Math.min(m, SHOWN_PER_SESSION);
  for (let i = 0; i < S; i++) {
    const share = drawShare(rShare, icc);
    shares.push(share);
    if (i >= SHOWN_SESSIONS) {
      counts.push(sampleBinomial(rFlag, m, share));
      continue;
    }
    const all: number[] = [];
    let c = 0;
    for (let j = 0; j < m; j++) {
      const f = rFlag.bool(share) ? 1 : 0;
      all.push(f);
      c += f;
    }
    counts.push(c);
    const r = rPos.fork();
    const home = HOMES[r.int(0, HOMES.length - 1)];
    const hb = zoneBox(home);
    const hs = spot(r, hb, 1);
    const as = spot(r, ARENA_BOX, 1.5);
    const flags: number[] = [];
    const xz: number[] = [];
    for (let k = 0; k < show; k++) {
      const f = all[Math.floor((k * m) / show)];
      const dx = r.normal(0, 0.9);
      const dz = r.normal(0, 0.9);
      const b = f ? ARENA_BOX : hb;
      const [cx, cz] = f ? as : hs;
      flags.push(f);
      xz.push(round(clampIn(cx + dx, b.min[0], b.max[0], 0.15), 3), round(clampIn(cz + dz, b.min[2], b.max[2], 0.15), 3));
    }
    shown.push({ home, flags, xz });
  }
  return { m, icc, shares, counts, shown };
}

/** Wynik jednego badania w procentach: próbki w Arenie / wszystkie próbki × 100. */
export const studyPct = (counts: readonly number[], m: number): number => (counts.reduce((a, b) => a + b, 0) / (counts.length * m)) * 100;

/** R powtórzeń całego badania (za każdym razem nowe sesje) — wyniki w procentach. */
export function repeatStudy(rng: Rng, R: number, S: number = SESSIONS, m: number = PER_SESSION, icc: number = ICC): number[] {
  const out: number[] = [];
  for (let r = 0; r < R; r++) out.push(oneStudyPct(rng, S, m, icc));
  return out;
}
export function oneStudyPct(rng: Rng, S: number, m: number, icc: number): number {
  let c = 0;
  for (let i = 0; i < S; i++) c += sampleBinomial(rng, m, drawShare(rng, icc));
  return (c / (S * m)) * 100;
}

/**
 * Korelacja wewnątrzgrupowa zmierzona z liczb próbek w Arenie (analiza wariancji dla flag 0/1, grupy równe):
 * zmienność między = m × suma (udział sesji − udział całości)² / (sesje − 1),
 * zmienność wewnątrz = suma liczba × (1 − udział sesji) / (próbki − sesje),
 * korelacja = (między − wewnątrz) / (między + (m − 1) × wewnątrz). To samo co `intraclassCorrelation` na flagach.
 */
export function iccFromCounts(counts: readonly number[], m: number): number | null {
  const k = counts.length;
  const N = k * m;
  if (k < 2 || m < 2) return null;
  const grand = counts.reduce((a, b) => a + b, 0) / N;
  let between = 0;
  let within = 0;
  for (const c of counts) {
    between += m * (c / m - grand) ** 2;
    within += c * (1 - c / m);
  }
  const msb = between / (k - 1);
  const msw = within / (N - k);
  const den = msb + (m - 1) * msw;
  return den > 0 ? (msb - msw) / den : null;
}

/** Odchylenie przez (liczba − 1) — rozrzut wyników powtórzeń jako szacunek. */
export function sdSample(xs: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1));
}

/** Trzy smugi do kroku 4: najwyższy udział, najniższy, najbliższy połowie (spośród pokazanych sesji, bez powtórzeń). */
export function threeSessions(counts: readonly number[], m: number): { high: number; low: number; half: number } {
  const n = Math.min(counts.length, SHOWN_SESSIONS);
  const idx = Array.from({ length: n }, (_, i) => i);
  const high = idx.reduce((b, i) => (counts[i] > counts[b] ? i : b), 0);
  const low = idx.reduce((b, i) => (counts[i] < counts[b] ? i : b), 0);
  const rest = idx.filter((i) => i !== high && i !== low);
  const half = rest.reduce((b, i) => (Math.abs(counts[i] / m - 0.5) < Math.abs(counts[b] / m - 0.5) ? i : b), rest[0] ?? 0);
  return { high, low, half };
}

/** Werdykt predykcji rozrzutu: nazwana pomyłka (błąd naiwny) zawsze „daleko”. */
export function spreadVerdict(guess: number, truth: number, naive: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (Math.abs(guess - naive) < d) return 'daleko';
  if (d <= 0.6) return 'trafione';
  return d <= 1.5 ? 'blisko' : 'daleko';
}

/** Manipulacja (zadanie 3): budżet wierszy i cel efektywnej liczebności. */
export const BUDGET = 20000;
export const TARGET_EFF = 1000;
export const MANIP_SESSIONS = { min: 20, max: 1000 };
export const MANIP_PER = { min: 1, max: 500 };
export const manipOk = (k: number, m: number): boolean => k * m <= BUDGET && effOf(k * m, m) >= TARGET_EFF - 1e-9;
/** Najmniejsza liczba sesji (po wszystkich ustawieniach suwaka), dla której jakaś liczba próbek spełnia warunek. */
export const MANIP_MIN_SESSIONS: number = (() => {
  for (let k = MANIP_SESSIONS.min; k <= MANIP_SESSIONS.max; k++) {
    for (let m = MANIP_PER.min; m <= Math.min(MANIP_PER.max, Math.floor(BUDGET / k)); m++) if (manipOk(k, m)) return k;
  }
  return MANIP_SESSIONS.max;
})();
