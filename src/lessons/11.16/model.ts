/**
 * Lekcja 11.16 — model: gracze z błędem konfiguracji cieni (generator lokalny), rachunki, wartości oczekiwane.
 * Gracz: parzystość identyfikatora (instrument), zapaleniec (ukryta cecha), cienie (cecha), czas sesji (wynik).
 * Czas sesji [min] = podstawa + przewaga zapaleńca × zapaleniec + efekt cieni × wysokie + wpływ bezpośredni × nieparzysty + szum.
 * Liczby pokazywane obok siebie liczone z zaokrąglonych wartości (odsetki do 3 miejsc, średnie do 2), żeby rachunek się zgadzał.
 */
import type { Env } from '../../engine/types';
import { instrumentalVariableWald } from '../../stats/causal';
import type { Rng } from '../../stats/rng';

export const STREAM_DATA = 1, STREAM_RUNS = 2;
export const DEFAULT_SEED_X = 24;
export const N = 4000, ODD_SHARE = 0.5, ENTH = 0.3, STAY = 5 / 7, BASE_MIN = 30, ADVANTAGE = 10, EFFECT = -2, SD_MIN = 12, DIRECT = 0;
export const STAY_WEAK = 0.04, DIRECT_TRAP = -1, F_RULE = 10, RUNS = 200;
export const STEP_ORDER = ['naiwnie', 'przypadek', 'iloraz', 'warunki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface World { n: number; enth: number; stay: number; adv: number; effect: number; direct: number }
export const WORLD0: World = { n: N, enth: ENTH, stay: STAY, adv: ADVANTAGE, effect: EFFECT, direct: DIRECT };

/** Zaokrąglenie „po ludzku” (połówki od zera), takie samo jak w kontroli tekstów. */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;

export interface Players { n: number; odd: Float64Array; enth: Float64Array; high: Float64Array; y: Float64Array }

/**
 * Losowanie graczy: każdy gracz zużywa zawsze trzy losowania (zapaleniec, zostawienie domyślnych, szum),
 * więc zmiana suwaka przesuwa progi, a nie przetasowuje świata, a mniejsza liczba graczy to początek większej.
 */
export function drawWith(rng: Rng, w: World): Players {
  const n = w.n, odd = new Float64Array(n), enth = new Float64Array(n), high = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ue = rng.float(), us = rng.float(), z = rng.normal(0, SD_MIN);
    odd[i] = i % 2;
    enth[i] = ue < w.enth ? 1 : 0;
    high[i] = enth[i] === 1 || (odd[i] === 1 && us < w.stay) ? 1 : 0;
    y[i] = BASE_MIN + w.adv * enth[i] + w.effect * high[i] + w.direct * odd[i] + z;
  }
  return { n, odd, enth, high, y };
}
export const drawPlayers = (env: Env, w: World = WORLD0): Players => drawWith(env.rng(STREAM_DATA), w);

export interface Stats {
  n: number; nHigh: number; nLow: number;
  shareHigh: number; enthAll: number; meanHigh: number | null; meanLow: number | null; naive: number | null;
  shareEven: number; shareOdd: number; dShare: number;
  timeEven: number; timeOdd: number; dTime: number;
  enthEven: number; enthOdd: number;
  ratio: number | null;      // różnica czasu / różnica odsetków (z zaokrąglonych), bez zaokrąglenia
  est: number | null;        // ratio do 1 miejsca
  hw: number | null;         // połowa przedziału ufności (z błędu standardowego), 1 miejsce
  lo: number | null; hi: number | null;
  se1: number;               // błąd różnicy odsetków (pierwszy etap), 4 miejsca
  f: number;                 // F pierwszego etapu = (różnica odsetków / jej błąd)², z pokazanych liczb
}

const CACHE = new WeakMap<Players, Stats>();
export function analyze(p: Players): Stats {
  const hit = CACHE.get(p);
  if (hit) return hit;
  const n = p.n;
  let nE = 0, nO = 0, hE = 0, hO = 0, eE = 0, eO = 0, yE = 0, yO = 0, nH = 0, yH = 0, yL = 0, nEn = 0;
  for (let i = 0; i < n; i++) {
    if (p.odd[i] === 1) { nO++; hO += p.high[i]; eO += p.enth[i]; yO += p.y[i]; } else { nE++; hE += p.high[i]; eE += p.enth[i]; yE += p.y[i]; }
    if (p.high[i] === 1) { nH++; yH += p.y[i]; } else yL += p.y[i];
    nEn += p.enth[i];
  }
  const nL = n - nH;
  const pE = hE / nE, pO = hO / nO;
  const shareEven = rnd(pE, 3), shareOdd = rnd(pO, 3), dShare = rnd(shareOdd - shareEven, 3);
  const timeEven = rnd(yE / nE, 2), timeOdd = rnd(yO / nO, 2), dTime = rnd(timeOdd - timeEven, 2);
  const meanHigh = nH > 0 ? rnd(yH / nH, 2) : null, meanLow = nL > 0 ? rnd(yL / nL, 2) : null;
  const naive = meanHigh !== null && meanLow !== null ? rnd(meanHigh - meanLow, 2) : null;
  const sse = nE * pE * (1 - pE) + nO * pO * (1 - pO), sxx = (nE * nO) / n;
  const se1 = Math.max(0.0001, rnd(Math.sqrt(sse / (n - 2) / sxx), 4));
  const f = (dShare / se1) ** 2;
  let ratio: number | null = dShare !== 0 ? dTime / dShare : null, est: number | null = null, hw: number | null = null, lo: number | null = null, hi: number | null = null;
  if (ratio !== null) {
    try {
      const e = instrumentalVariableWald(p.y, p.high, p.odd).effect;
      const half = (e.upper - e.lower) / 2;
      if (Number.isFinite(half) && Number.isFinite(ratio)) {
        est = rnd(ratio, 1); hw = rnd(half, 1); lo = rnd(est - hw, 1); hi = rnd(est + hw, 1);
      } else ratio = null;
    } catch { ratio = null; }
  }
  const s: Stats = {
    n, nHigh: nH, nLow: nL, shareHigh: rnd(nH / n, 3), enthAll: rnd(nEn / n, 3), meanHigh, meanLow, naive,
    shareEven, shareOdd, dShare, timeEven, timeOdd, dTime, enthEven: rnd(eE / nE, 3), enthOdd: rnd(eO / nO, 3),
    ratio, est, hw, lo, hi, se1, f,
  };
  CACHE.set(p, s);
  return s;
}

export interface Expected { shareHigh: number; shareEven: number; shareOdd: number; dShare: number; timeEven: number; timeOdd: number; dTime: number; ratio: number | null; naive: number | null }
/** Wartości oczekiwane (bez losowania): suma po komórkach parzystość × typ gracza. */
export function expected(w: World): Expected {
  const e = w.enth, s = w.stay, h = ODD_SHARE;
  const cells: Array<{ p: number; odd: number; high: number; enth: number }> = [
    { p: (1 - h) * e, odd: 0, high: 1, enth: 1 }, { p: h * e, odd: 1, high: 1, enth: 1 },
    { p: h * (1 - e) * s, odd: 1, high: 1, enth: 0 }, { p: h * (1 - e) * (1 - s), odd: 1, high: 0, enth: 0 }, { p: (1 - h) * (1 - e), odd: 0, high: 0, enth: 0 },
  ];
  const time = (c: { odd: number; high: number; enth: number }): number => BASE_MIN + w.adv * c.enth + w.effect * c.high + w.direct * c.odd;
  const part = (f: (c: (typeof cells)[number]) => boolean): { p: number; t: number } => {
    const cs = cells.filter(f), p = cs.reduce((a, c) => a + c.p, 0);
    return { p, t: p > 0 ? cs.reduce((a, c) => a + c.p * time(c), 0) / p : NaN };
  };
  const ev = part((c) => c.odd === 0), od = part((c) => c.odd === 1), hi = part((c) => c.high === 1), lo = part((c) => c.high === 0);
  const shareEven = part((c) => c.odd === 0 && c.high === 1).p / ev.p, shareOdd = part((c) => c.odd === 1 && c.high === 1).p / od.p;
  const dShare = shareOdd - shareEven, dTime = od.t - ev.t;
  return {
    shareHigh: hi.p, shareEven, shareOdd, dShare, timeEven: ev.t, timeOdd: od.t, dTime,
    ratio: dShare > 0 ? dTime / dShare : null, naive: hi.p > 0 && lo.p > 0 ? hi.t - lo.t : null,
  };
}

// ───────────── powtórzone przebiegi (pułapka 1) ─────────────

export interface Run { est: number; lo: number; hi: number; f: number }
export function oneRun(rng: Rng, w: World): Run | null {
  const p = drawWith(rng, w);
  try {
    const r = instrumentalVariableWald(p.y, p.high, p.odd), e = r.effect;
    if (![e.estimate, e.lower, e.upper, r.firstStageF].every(Number.isFinite)) return null;
    return { est: e.estimate, lo: e.lower, hi: e.upper, f: r.firstStageF };
  } catch { return null; }
}
const quant = (sorted: readonly number[], q: number): number => {
  const pos = (sorted.length - 1) * q, i = Math.floor(pos);
  return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * (pos - i) : sorted[i];
};
export interface RunSummary { done: number; q1: number; q3: number; cover0: number; coverTruth: number; fMed: number }
export function summarizeRuns(runs: readonly Run[], truth: number): RunSummary | null {
  if (runs.length === 0) return null;
  const est = runs.map((r) => r.est).sort((a, b) => a - b), fs = runs.map((r) => r.f).sort((a, b) => a - b);
  return {
    done: runs.length, q1: quant(est, 0.25), q3: quant(est, 0.75),
    cover0: runs.filter((r) => r.lo <= 0 && r.hi >= 0).length, coverTruth: runs.filter((r) => r.lo <= truth && r.hi >= truth).length, fMed: quant(fs, 0.5),
  };
}

/** Dokładność odczytu wyniku (1 miejsce po przecinku) z zapasem na zaokrąglenie. */
export const GUESS_HIT = 0.06;
/**
 * Pomyłka z kroku 3: ktoś odczytuje wpływ parzystości na czas sesji jako wpływ cieni (bez dzielenia).
 * „Trafione” tylko w granicach dokładności odczytu; nazwana pomyłka sprawdzana przed progiem „blisko”.
 */
export function guessVerdict(g: number, st: Stats): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - (st.ratio as number));
  if (d <= GUESS_HIT) return 'trafione';
  if (Math.abs(g - st.dTime) < d) return 'daleko';
  return d <= 1 ? 'blisko' : 'daleko';
}
