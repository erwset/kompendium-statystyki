import { normalQuantile, normalSf } from '../../stats/dist';
import { hashPair32 } from '../../stats/generators';
import { welchTTest } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, WEEKLY_RHYTHM, zoneFrameMs } from '../../world';

// ── stałe świata lekcji: tydzień w Arenie ──
export const N_SMALL = 200, N_BIG = 2000, SPLITS = 1000, WEEKS = 100, ALPHA = 0.05;
export const NOISE_MS = 2, ULTRA_MS = 3, ULTRA_BASE = 0.2, ULTRA_DIFF = 0.2;
/** Udział nowych graczy w dniach pn…nd. */
export const NEW_SHARE = [0.1, 0.1, 0.1, 0.1, 0.2, 0.3, 0.3] as const;
/** Kalendarz: dni 0–2 (pn–śr) stare oświetlenie, od dnia 3 (czwartek) nowe. */
export const SWITCH_DAY = 3;
export const FRAME_MS = [0, 1, 2].map((h) => zoneFrameMs('arena', h as 0 | 1 | 2));
export const STREAM_WEEK = 1, STREAM_BIG = 2, STREAM_SPLITS = 3, STREAM_SALT = 4, STREAM_ALARM_SMALL = 5, STREAM_ALARM_BIG = 6, STREAM_TRAP = 7;
export const DEFAULT_SEED_X = 1;
/** Pułapka 2: rano ultra rzadziej o tyle, wieczorem częściej o tyle (rytm dobowy). */
export const EVENING_SHIFT = 0.1;
export const DAY_NAMES = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'] as const;
export const WEAK_SHARE = HARDWARE_SHARES[0];
/** „pn–śr” — pierwszy i ostatni dzień zakresu. */
export const daysWord = (days: readonly number[]): string => `${DAY_NAMES[days[0]]}–${DAY_NAMES[days[days.length - 1]]}`;
/** Liczba z tekstu po polsku („0,340”) — żeby rachunek szedł z POKAZANYCH liczb. */
export const shown = (text: string): number => Number(text.replace(',', '.').replace('−', '-'));

export const STEP_ORDER = ['propozycje', 'losowanie', 'nierownowaga', 'ukryte', 'kalendarz', 'alarmy', 'warunki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type AssignKind = 'losowy' | 'kalendarz' | 'tygodnie' | 'pierwsi';
export interface WorldOpts { ultraDiff: number; ultraMs: number; effect: number; eveningShift?: number }
export const BASE_OPTS: WorldOpts = { ultraDiff: ULTRA_DIFF, ultraMs: ULTRA_MS, effect: 0 };

/** Udział „ultra” w dniu: pn–cz podstawa, piątek połowa różnicy, weekend cała różnica. */
export const ultraShare = (day: number, diff: number): number => ULTRA_BASE + (day < 4 ? 0 : day === 4 ? diff / 2 : diff);
const RHYTHM_SUM = WEEKLY_RHYTHM.reduce((a, b) => a + b, 0);

/** Zaokrąglanie narastające: części sumują się do zaokrąglonej sumy, każda blisko swojej wartości. */
export function runningRound(expected: readonly number[]): number[] {
  let acc = 0, prev = 0;
  return expected.map((e) => { acc += e; const c = Math.round(acc + 1e-9), k = c - prev; prev = c; return k; });
}
export const dayCounts = (n: number): number[] => runningRound(WEEKLY_RHYTHM.map((r) => (n * r) / RHYTHM_SUM));

/** Sesje tygodnia (kolejno: dzień, potem godzina rozpoczęcia). `fresh` = nowy gracz, `ultra` = ustawienia ultra (poza logami). */
export interface Week { day: number[]; hw: number[]; fresh: number[]; ultra: number[]; frame: number[] }

function pickSlots(size: number, k: number, rng: Rng): number[] {
  const a = Array.from({ length: size }, (_, i) => (i < k ? 1 : 0));
  return rng.shuffle(a);
}

/**
 * Tydzień w trybie dokładnym: liczba sesji w dniu i liczba sesji z każdą cechą zaokrąglone z udziałów,
 * losowe jest tylko to, KTÓRE sesje dnia mają cechę, i szum czasu klatki.
 * `eveningShift`: w pierwszej połowie dnia ultra rzadziej o tyle, w drugiej częściej (pułapka 2).
 */
export function drawWeekExact(n: number, rng: Rng, o: WorldOpts): Week {
  const counts = dayCounts(n), shift = o.eveningShift ?? 0;
  const freshK = runningRound(counts.map((c, d) => c * NEW_SHARE[d]));
  const halves = counts.flatMap((c) => [Math.floor(c / 2), c - Math.floor(c / 2)]);
  const ultraK = runningRound(halves.map((h, i) => h * (ultraShare(i >> 1, o.ultraDiff) + (i % 2 === 0 ? -shift : shift))));
  const w: Week = { day: [], hw: [], fresh: [], ultra: [], frame: [] };
  counts.forEach((c, d) => {
    const hk = runningRound(HARDWARE_SHARES.map((s) => s * c));
    const hw = rng.shuffle(hk.flatMap((k, h) => Array<number>(k).fill(h)));
    const fresh = pickSlots(c, freshK[d], rng);
    const ultra = [...pickSlots(halves[2 * d], ultraK[2 * d], rng), ...pickSlots(halves[2 * d + 1], ultraK[2 * d + 1], rng)];
    for (let i = 0; i < c; i++) {
      w.day.push(d); w.hw.push(hw[i]); w.fresh.push(fresh[i]); w.ultra.push(ultra[i]);
      w.frame.push(FRAME_MS[hw[i]] + o.ultraMs * ultra[i] + rng.normal(0, NOISE_MS));
    }
  });
  return w;
}

const RHYTHM_CUM = WEEKLY_RHYTHM.map((_, i) => WEEKLY_RHYTHM.slice(0, i + 1).reduce((a, b) => a + b, 0) / RHYTHM_SUM);
const HW_CUM = [HARDWARE_SHARES[0], HARDWARE_SHARES[0] + HARDWARE_SHARES[1], 1];
const pickCum = (cum: readonly number[], u: number): number => { let i = 0; while (i < cum.length - 1 && u >= cum[i]) i++; return i; };

/** Tydzień w trybie losowym (do „100 tygodni”): dzień, sprzęt i ultra losowane osobno dla każdej sesji. */
export function drawWeekRandom(n: number, rng: Rng, o: WorldOpts): { day: Int8Array; frame: Float64Array } {
  const day = new Int8Array(n), frame = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const d = pickCum(RHYTHM_CUM, rng.float()), h = pickCum(HW_CUM, rng.float());
    day[i] = d;
    frame[i] = FRAME_MS[h] + (rng.bool(ultraShare(d, o.ultraDiff)) ? o.ultraMs : 0) + rng.normal(0, NOISE_MS);
  }
  return { day, frame };
}

/** Dwa pełne tygodnie po połowie sesji (piaskownica: „tydzień 1 kontra tydzień 2”); dni drugiego tygodnia mają numery 7…13. */
export function drawTwoWeeks(n: number, rng: Rng, o: WorldOpts): Week {
  const a = drawWeekExact(Math.floor(n / 2), rng, o), b = drawWeekExact(n - Math.floor(n / 2), rng, o);
  return { day: [...a.day, ...b.day.map((d) => d + 7)], hw: [...a.hw, ...b.hw], fresh: [...a.fresh, ...b.fresh], ultra: [...a.ultra, ...b.ultra], frame: [...a.frame, ...b.frame] };
}

// ── przydziały: 1 = nowe oświetlenie, 0 = stare ──
/** Skrót identyfikatora daje każdej sesji pseudolosową liczbę; połowa z najmniejszymi dostaje nowe oświetlenie. */
export function assignRandom(n: number, salt: number): number[] {
  // klucz = skrót × 2^20 + numer sesji: sortowanie liczb (natywne) daje ten sam porządek co stabilne sortowanie po skrócie
  const key = new Float64Array(n);
  for (let i = 0; i < n; i++) key[i] = hashPair32(i, salt) * 1048576 + i;
  key.sort();
  const g = Array<number>(n).fill(0);
  for (let k = 0; k < Math.floor(n / 2); k++) g[key[k] % 1048576] = 1;
  return g;
}
export const assignCalendar = (day: ArrayLike<number>): number[] => Array.from(day, (d) => (d >= SWITCH_DAY ? 1 : 0));
/** „Kto pierwszy, ten nowy”: pierwsza połowa sesji każdego dnia dostaje nowe oświetlenie. */
export function assignFirstHalf(day: readonly number[]): number[] {
  const counts = Array<number>(7).fill(0);
  for (const d of day) counts[d]++;
  const seen = Array<number>(7).fill(0);
  return day.map((d) => (seen[d]++ < Math.floor(counts[d] / 2) ? 1 : 0));
}
export const newSalt = (rng: Rng): number => rng.int(0, 2 ** 31 - 1);
const randomMemo = new Map<string, number[]>();
/** Przydział danego rodzaju (losowy pamiętany — ten sam skrót daje ten sam podział). */
export function assignOf(kind: AssignKind, w: Week, salt: number): number[] {
  if (kind === 'kalendarz') return assignCalendar(w.day);
  if (kind === 'tygodnie') return w.day.map((d) => (d >= 7 ? 1 : 0));
  if (kind === 'pierwsi') return assignFirstHalf(w.day);
  const key = `${w.day.length}:${salt}`;
  let g = randomMemo.get(key);
  if (!g) { if (randomMemo.size > 50) randomMemo.clear(); g = assignRandom(w.day.length, salt); randomMemo.set(key, g); }
  return g;
}

// ── tablica równowagi ──
export type Pair = [number, number];
export interface Balance { n: Pair; weak: Pair; fresh: Pair; ultra: Pair }
export function balance(w: Week, g: readonly number[], weight?: readonly number[]): Balance {
  const tot: Pair = [0, 0], weak: Pair = [0, 0], fresh: Pair = [0, 0], ultra: Pair = [0, 0], n: Pair = [0, 0];
  g.forEach((k, i) => {
    const v = weight ? weight[i] : 1;
    n[k]++; tot[k] += v; weak[k] += w.hw[i] === 0 ? v : 0; fresh[k] += v * w.fresh[i]; ultra[k] += v * w.ultra[i];
  });
  const sh = (x: Pair): Pair => [x[0] / tot[0], x[1] / tot[1]];
  return { n, weak: sh(weak), fresh: sh(fresh), ultra: sh(ultra) };
}
/** Wagi wyrównujące udział nowych graczy w obu grupach do udziału w całym tygodniu. */
export function freshWeights(w: Week, g: readonly number[]): number[] {
  const all = w.fresh.reduce((a, b) => a + b, 0) / w.fresh.length;
  const cnt = [[0, 0], [0, 0]];
  g.forEach((k, i) => { cnt[k][w.fresh[i]]++; });
  return g.map((k, i) => {
    const groupShare = cnt[k][1] / (cnt[k][0] + cnt[k][1]);
    return w.fresh[i] === 1 ? all / groupShare : (1 - all) / (1 - groupShare);
  });
}
/** Typowa nierównowaga odsetka przy losowym podziale: pierwiastek z (odsetek × (1 − odsetek) × (1 / nA + 1 / nB)). */
export const typicalImbalance = (p: number, nA: number, nB: number): number => Math.sqrt(p * (1 - p) * (1 / nA + 1 / nB));

/** Różnica średnich (nowe − stare) i wartość p testu Welcha; nowe dostaje prawdziwy efekt oświetlenia. */
export function frameTest(frame: ArrayLike<number>, g: ArrayLike<number>, effect: number): { diff: number; p: number } {
  const a: number[] = [], b: number[] = [];
  for (let i = 0; i < g.length; i++) (g[i] === 1 ? b.push(frame[i] + effect) : a.push(frame[i]));
  const r = welchTTest(a, b);
  return { diff: r.estimate ?? NaN, p: r.pValue };
}
/** Średnia ważona różnica (nowe − stare) — do wyrównania w pułapce 1. */
export function weightedDiff(frame: readonly number[], g: readonly number[], wt: readonly number[]): number {
  const s = [0, 0], t = [0, 0];
  g.forEach((k, i) => { s[k] += wt[i] * frame[i]; t[k] += wt[i]; });
  return s[1] / t[1] - s[0] / t[0];
}

/** Różnice odsetka cechy (nowe − stare, w punktach procentowych) dla `count` losowych podziałów na połowy. */
export function splitDiffs(values: readonly number[], count: number, rng: Rng): number[] {
  const n = values.length, h = Math.floor(n / 2), a = Uint8Array.from(values), total = values.reduce((x, y) => x + y, 0);
  const out: number[] = [];
  for (let c = 0; c < count; c++) {
    let s = 0;
    for (let i = 0; i < h; i++) {
      const j = rng.int(i, n - 1), t = a[i]; a[i] = a[j]; a[j] = t; s += a[i];
    }
    out.push(100 * (s / h - (total - s) / (n - h)));
  }
  return out;
}
export const sdOf = (xs: readonly number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

/** Jeden symulowany tydzień (tryb losowy): wartość p dla każdego z podanych przydziałów na tych samych sesjach. */
export function simulateWeek(n: number, rng: Rng, o: WorldOpts, kinds: readonly AssignKind[]): number[] {
  const w = drawWeekRandom(n, rng, o), salt = newSalt(rng);
  let two: { day: Int8Array; frame: Float64Array } | null = null;
  return kinds.map((k) => {
    if (k === 'tygodnie') {
      two ??= drawWeekRandom(n - Math.floor(n / 2), rng, o);
      const half = Math.floor(n / 2), frame = [...w.frame.subarray(0, half), ...two.frame];
      return frameTest(frame, frame.map((_, i) => (i < half ? 0 : 1)), o.effect).p;
    }
    const g = k === 'kalendarz' ? assignCalendar(w.day) : assignRandom(n, salt);
    return frameTest(w.frame, g, o.effect).p;
  });
}
/** Tygodnie z p < 0,05 (1 = fałszywy alarm przy zerowym efekcie) dla obu przydziałów kroku 6. */
export function simulateWeeks(weeks: number, n: number, rng: Rng): { losowy: number[]; kalendarz: number[] } {
  const out = { losowy: [] as number[], kalendarz: [] as number[] };
  for (let k = 0; k < weeks; k++) {
    const [pr, pc] = simulateWeek(n, rng, BASE_OPTS, ['losowy', 'kalendarz']);
    out.losowy.push(pr < ALPHA ? 1 : 0); out.kalendarz.push(pc < ALPHA ? 1 : 0);
  }
  return out;
}

// ── rachunki bez losowania ──
const weightedShare = (days: number[], share: (d: number) => number): number =>
  days.reduce((a, d) => a + WEEKLY_RHYTHM[d] * share(d), 0) / days.reduce((a, d) => a + WEEKLY_RHYTHM[d], 0);
export const DAYS_BEFORE = [0, 1, 2], DAYS_AFTER = [3, 4, 5, 6], ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const RHYTHM_BEFORE = DAYS_BEFORE.reduce((a, d) => a + WEEKLY_RHYTHM[d], 0);
export const RHYTHM_AFTER = DAYS_AFTER.reduce((a, d) => a + WEEKLY_RHYTHM[d], 0);
export const SHARE_BEFORE = RHYTHM_BEFORE / RHYTHM_SUM;
export const freshShare = (days: number[]): number => weightedShare(days, (d) => NEW_SHARE[d]);
export const ultraShareOf = (days: number[], diff: number): number => weightedShare(days, (d) => ultraShare(d, diff));
const FRAME_MEAN = HARDWARE_SHARES.reduce((a, s, h) => a + s * FRAME_MS[h], 0);
export const HW_VAR = HARDWARE_SHARES.reduce((a, s, h) => a + s * (FRAME_MS[h] - FRAME_MEAN) ** 2, 0);

/** Udział grupy „nowe” i udziały ultra w obu grupach przy danym przydziale (bez losowania). */
export function groupTruth(kind: AssignKind, diff: number): { share1: number; u0: number; u1: number } {
  if (kind === 'kalendarz') return { share1: 1 - SHARE_BEFORE, u0: ultraShareOf(DAYS_BEFORE, diff), u1: ultraShareOf(DAYS_AFTER, diff) };
  const u = ultraShareOf(ALL_DAYS, diff);
  return { share1: 0.5, u0: u, u1: u };
}
/** Pozorny efekt + prawdziwy = różnica udziału ultra × wpływ ultra + efekt oświetlenia. */
export const biasTruth = (kind: AssignKind, o: WorldOpts): number => {
  const t = groupTruth(kind, o.ultraDiff);
  return (t.u1 - t.u0) * o.ultraMs + o.effect;
};
/** Błąd różnicy średnich (rachunek): pierwiastek z (wariancja stare / liczba stare + wariancja nowe / liczba nowe). */
export function seTruth(kind: AssignKind, n: number, o: WorldOpts): number {
  const t = groupTruth(kind, o.ultraDiff), v = (u: number): number => HW_VAR + o.ultraMs ** 2 * u * (1 - u) + NOISE_MS ** 2;
  return Math.sqrt(v(t.u0) / (n * (1 - t.share1)) + v(t.u1) / (n * t.share1));
}
/** Szansa p < 0,05 w jednym tygodniu (przybliżenie rozkładem normalnym). */
export function alarmTruth(kind: AssignKind, n: number, o: WorldOpts): number {
  const z = biasTruth(kind, o) / seTruth(kind, n, o), q = normalQuantile(1 - ALPHA / 2);
  return normalSf(q - z) + normalSf(q + z);
}

/** Pułapka 1 (bez losowania): udział ultra w grupie „po” po wyrównaniu udziału nowych graczy do całego tygodnia. */
export function ultraAfterFreshWeighted(diff: number): number {
  const all = freshShare(ALL_DAYS), grp = freshShare(DAYS_AFTER), w1 = all / grp, w0 = (1 - all) / (1 - grp);
  let num = 0, den = 0;
  for (const d of DAYS_AFTER) { const wt = WEEKLY_RHYTHM[d] * (NEW_SHARE[d] * w1 + (1 - NEW_SHARE[d]) * w0); num += wt * ultraShare(d, diff); den += wt; }
  return num / den;
}

// ── histogram różnic i symulacje (pamiętane: zależą tylko od ziarna) ──
export const HIST_MIN = -20, HIST_MAX = 20, HIST_BIN = 2;
/** `lo` — lewa granica pierwszego kubełka; `sd` — odchylenie różnic z symulacji; `truth` — typowa nierównowaga ze wzoru (punkty). */
export interface Hist { lo: number; counts: number[]; sd: number; out: number; truth: number }
/** Kubełki co 2 punkty; przy 100 / 100 różnice idą co 2 punkty, więc granice przesuwamy tak, by każda wartość leżała w środku kubełka. */
export function histOf(values: readonly number[], diffs: readonly number[]): Hist {
  const n = values.length, h = Math.floor(n / 2), total = values.reduce((a, b) => a + b, 0);
  const shift = n === 2 * h && h === 100 && total % 2 === 0 ? -1 : 0;
  const lo = HIST_MIN + shift, bins = Math.round((HIST_MAX - HIST_MIN) / HIST_BIN) - shift;
  const counts = Array<number>(bins).fill(0);
  let out = 0;
  for (const d of diffs) {
    const k = Math.floor((d - lo) / HIST_BIN + 1e-9);
    if (k < 0 || k >= bins) out++; else counts[k]++;
  }
  return { lo, counts, sd: sdOf(diffs), out, truth: 100 * typicalImbalance(total / n, h, n - h) };
}

const alarmMemo = new Map<number, { losowy: number[]; kalendarz: number[] }[]>();
/** Krok 6: 100 tygodni przy 200 i przy 2 000 sesji (pamiętane po ziarnie). */
export function alarmRuns(seed: number, small: () => Rng, big: () => Rng): { losowy: number[]; kalendarz: number[] }[] {
  let r = alarmMemo.get(seed);
  if (!r) {
    if (alarmMemo.size > 20) alarmMemo.clear();
    r = [simulateWeeks(WEEKS, N_SMALL, small()), simulateWeeks(WEEKS, N_BIG, big())];
    alarmMemo.set(seed, r);
  }
  return r;
}
export const hits = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

// ── oceny predykcji ──
export const RATIO_TRUE = Math.sqrt(N_BIG / N_SMALL);
export function ratioVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - RATIO_TRUE);
  if (d <= 0.35) return 'trafione';
  if (Math.abs(g - N_BIG / N_SMALL) < d) return 'daleko'; // „10 razy” — liczebność zamiast pierwiastka
  return d <= 1 ? 'blisko' : 'daleko';
}
export const WEEKS_HIT: Pair = [50, 72], WEEKS_NEAR: Pair = [35, 85];
export function weeksVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - ALPHA * WEEKS) <= 3) return 'daleko'; // „5 na 100” — obietnica testu bez obciążenia
  if (g >= WEEKS_HIT[0] && g <= WEEKS_HIT[1]) return 'trafione';
  return g >= WEEKS_NEAR[0] && g <= WEEKS_NEAR[1] ? 'blisko' : 'daleko';
}
