/**
 * Lekcja 11.11 — model: sesje Areny przed i po buildzie 1.6, klasy sprzętu, szum kwantylowy (jak 1.14 i 11.5).
 * Tryb dokładny: w każdej komórce (okres × klasa × cecha) wartości = średnia + rozrzut × kwantyl dzwonu z pozycji
 * (j + 0,5) / liczba, potasowane — średnie komórek są dokładne przy każdym ziarnie. Ziarno decyduje tylko
 * o kolejności wartości i o tym, które sesje „przed” trafiają do par.
 * Opcje pokazów: ukryta cecha ultra (pułapka 1), przycięcia jako pośrednik (pułapka 2), nowa klasa tylko po (pułapka 3).
 */
import type { Env } from '../../engine/types';
import { directStandardization, inverseProbabilityWeighting } from '../../stats/causal';
import { normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, zoneFrameMs } from '../../world';

export const DEFAULT_SEED_X = 154;   // przebieg domyślny: pary −1,00 (równy efekt), −0,83 (różny), −0,58 (ultra)
export const STREAM_DATA = 1;
export const N = 1200, SD = 2, BLOCKS = 60;   // 1 klocek = liczba sesji okresu / 60 (przy 1 200: 20 sesji)
export const r2 = (x: number): number => Math.round(x * 100 + Math.sign(x) * 1e-9) / 100;
export const r3 = (x: number): number => Math.round(x * 1000 + Math.sign(x) * 1e-9) / 1000;
export const BASE: readonly number[] = [0, 1, 2].map((h) => r2(zoneFrameMs('arena', h as 0 | 1 | 2)));
export const SHARES_BEFORE: readonly number[] = HARDWARE_SHARES;
export const SHARES_AFTER: readonly number[] = [0.1, 0.35, 0.55];
export const EFFECT = -1;
export const EFFECT_HETERO: readonly number[] = [-2, -1, -0.5];
export const ULTRA_BEFORE = 0.2, ULTRA_AFTER = 0.34, ULTRA_MS = 3;
export const CLIP_BEFORE = 0.6, CLIP_AFTER = 0.2, CLIP_MS = 2;
export const NEW_SHARE = 0.15, NEW_MS = 14;
export const HW_NAMES = ['słaby', 'średni', 'mocny', 'nowa'] as const;

export const STEP_ORDER = ['surowo', 'warstwy', 'przeliczenie', 'wazenie', 'pary', 'dla-kogo', 'granice', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface Cfg {
  n: number; before: readonly number[]; after: readonly number[]; effect: readonly number[]; sd: number;
  ultra: boolean; clip: boolean; newClass: boolean; exact: boolean;
}
export const CFG: Cfg = { n: N, before: SHARES_BEFORE, after: SHARES_AFTER, effect: [EFFECT, EFFECT, EFFECT], sd: SD, ultra: false, clip: false, newClass: false, exact: true };
export const CFG_HETERO: Cfg = { ...CFG, effect: EFFECT_HETERO };

/** Liczby sesji w klasach: udziały × n, zaokrąglone metodą największych reszt (suma = n). */
export function counts(n: number, shares: readonly number[]): number[] {
  const raw = shares.map((s) => s * n), out = raw.map((v) => Math.floor(v + 1e-9));
  const order = raw.map((v, i) => ({ i, rest: v - out[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0, left = n - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k % order.length].i]++;
  return out;
}
/** Udziały klas w okresie (z nową klasą tylko po: dawne udziały × 0,85 + 15% nowej). */
export const periodShares = (cfg: Cfg, post: boolean): number[] =>
  post ? (cfg.newClass ? [...cfg.after.map((s) => s * (1 - NEW_SHARE)), NEW_SHARE] : [...cfg.after]) : [...cfg.before];

export interface World { post: number[]; hw: number[]; f: number[]; ms: number[]; key: number[] }

function cellMean(cfg: Cfg, post: number, h: number, f: number): number {
  if (h === 3) return NEW_MS;
  let m = BASE[h] + (post ? cfg.effect[h] : 0);
  if (cfg.ultra) m += f * ULTRA_MS;
  if (cfg.clip) m += CLIP_MS * (f - CLIP_BEFORE) - (post ? CLIP_MS * (CLIP_AFTER - CLIP_BEFORE) : 0);
  return m;
}
const featureShare = (cfg: Cfg, post: number): number => (cfg.ultra ? (post ? ULTRA_AFTER : ULTRA_BEFORE) : cfg.clip ? (post ? CLIP_AFTER : CLIP_BEFORE) : 0);

/** Sesje obu okresów. Zużycie generatora nie zależy od efektów — przełącznik efektu zmienia tylko średnie. */
export function drawWorld(cfg: Cfg, rng: Rng): World {
  const w: World = { post: [], hw: [], f: [], ms: [], key: [] };
  for (const post of [0, 1]) {
    const cnt = counts(cfg.n, periodShares(cfg, post === 1));
    cnt.forEach((nh, h) => {
      const k = Math.round(nh * featureShare(cfg, post));
      for (const f of [1, 0]) {
        const m = f ? k : nh - k;
        const z = cfg.exact ? rng.shuffle(Array.from({ length: m }, (_, j) => normalQuantile((j + 0.5) / m))) : Array.from({ length: m }, () => rng.normal(0, 1));
        for (const v of z) { w.post.push(post); w.hw.push(h); w.f.push(f); w.ms.push(cellMean(cfg, post, h, f) + cfg.sd * v); w.key.push(rng.float()); }
      }
    });
  }
  return w;
}
export const worldOf = (cfg: Cfg, env: Env): World => drawWorld(cfg, env.rng(STREAM_DATA));

export type Ref = 'przed' | 'po' | 'razem';
export interface Cell { h: number; nB: number; nA: number; mB: number; mA: number; wB: number; wA: number }
export interface Result {
  meanB: number; meanA: number; raw: number; restd: number | null; restdMean: number | null; strata: number | null;
  ipw: number | null; ipwMeanA: number; ipwMeanB: number; pairs: number | null; matched: number; unmatched: number;
  cells: Cell[]; truth: Record<Ref, number>; ref: Ref;
}
interface Agg { n: number; s: number }
function groupBy(w: World, post: number, key: (i: number) => number): Map<number, Agg> {
  const m = new Map<number, Agg>();
  for (let i = 0; i < w.ms.length; i++) if (w.post[i] === post) {
    const g = key(i), a = m.get(g) ?? { n: 0, s: 0 };
    a.n++; a.s += w.ms[i]; m.set(g, a);
  }
  return m;
}
const total = (m: Map<number, Agg>): number => [...m.values()].reduce((a, b) => a + b.n, 0);

/** Pary: w każdej warstwie sesje po i przed ułożone wg losowego klucza; k-ta sesja po → (k mod liczba przed)-ta sesja przed. */
function pairEffect(w: World, key: (i: number) => number): { effect: number | null; matched: number; unmatched: number } {
  const by = new Map<number, { a: number[]; b: number[] }>();
  for (let i = 0; i < w.ms.length; i++) {
    const g = key(i), e = by.get(g) ?? { a: [], b: [] };
    (w.post[i] ? e.a : e.b).push(i); by.set(g, e);
  }
  let sum = 0, matched = 0, unmatched = 0;
  for (const { a, b } of by.values()) {
    if (b.length === 0) { unmatched += a.length; continue; }
    a.sort((x, y) => w.key[x] - w.key[y]); b.sort((x, y) => w.key[x] - w.key[y]);
    a.forEach((i, k) => { sum += w.ms[i] - w.ms[b[k % b.length]]; matched++; });
  }
  return { effect: matched > 0 ? sum / matched : null, matched, unmatched };
}

/** Prawdziwy efekt buildu w składzie odniesienia (tylko klasy obecne przed i po; z generatora, bez losowania). */
export function truthOf(cfg: Cfg, ref: Ref): number {
  const cb = counts(cfg.n, periodShares(cfg, false)), ca = counts(cfg.n, periodShares(cfg, true));
  let s = 0, wsum = 0;
  for (let h = 0; h < 3; h++) {
    const wt = ref === 'przed' ? cb[h] : ref === 'po' ? ca[h] : cb[h] + ca[h];
    s += wt * cfg.effect[h]; wsum += wt;
  }
  return s / wsum;
}

/** Wszystkie techniki naraz. `adjustClip` — warstwy sprzęt × przycięcia (pułapka 2). */
export function analyze(w: World, cfg: Cfg, ref: Ref = 'przed', adjustClip = false): Result {
  const key = adjustClip ? (i: number) => w.hw[i] + 4 * w.f[i] : (i: number) => w.hw[i];
  const B = groupBy(w, 0, key), A = groupBy(w, 1, key), nB = total(B), nA = total(A);
  const meanB = [...B.values()].reduce((a, b) => a + b.s, 0) / nB, meanA = [...A.values()].reduce((a, b) => a + b.s, 0) / nA;
  const strataIds = [...new Set([...B.keys(), ...A.keys()])].sort((a, b) => a - b);
  const both = strataIds.every((g) => B.has(g) && A.has(g));
  let strata: number | null = 0;
  if (ref !== 'przed' && !both) strata = null;
  else for (const g of strataIds) {
    const b = B.get(g), a = A.get(g);
    if (!b || !a) continue;
    const wt = ref === 'przed' ? b.n / nB : ref === 'po' ? a.n / nA : (a.n + b.n) / (nA + nB);
    strata += wt * (a.s / a.n - b.s / b.n);
  }
  const iA: number[] = [], iB: number[] = [];
  w.ms.forEach((_, i) => (w.post[i] ? iA : iB).push(i));
  let restd: number | null = null, restdMean: number | null = null;
  if (ref === 'przed') {
    const d = directStandardization(iA.map((i) => w.ms[i]), iA.map(key), iB.map((i) => w.ms[i]), iB.map(key));
    restd = d.adjustedEffect; restdMean = d.standardizedAfter;
  } else if (both && strata !== null) { restd = strata; restdMean = ref === 'po' ? meanA : meanB + strata; }
  let ipw: number | null = null, ipwMeanA = NaN, ipwMeanB = NaN;
  try {
    const r = inverseProbabilityWeighting(w.ms, w.post, { strata: w.ms.map((_, i) => key(i)) });
    ipw = r.effect.estimate; ipwMeanA = r.treatedMean; ipwMeanB = r.controlMean;
  } catch { /* brak nakładania się — ważenie niemożliwe */ }
  const p = pairEffect(w, key);
  const HB = groupBy(w, 0, (i) => w.hw[i]), HA = groupBy(w, 1, (i) => w.hw[i]);
  const cells: Cell[] = [...new Set([...HB.keys(), ...HA.keys()])].sort((a, b) => a - b).map((h) => {
    const b = HB.get(h), a = HA.get(h), nb = b?.n ?? 0, na = a?.n ?? 0, e = na / (na + nb);
    return { h, nB: nb, nA: na, mB: b ? b.s / b.n : NaN, mA: a ? a.s / a.n : NaN, wA: e > 0 && e < 1 ? 1 / e : NaN, wB: e > 0 && e < 1 ? 1 / (1 - e) : NaN };
  });
  return {
    meanB, meanA, raw: meanA - meanB, restd, restdMean, strata, ipw, ipwMeanA, ipwMeanB, pairs: p.effect, matched: p.matched, unmatched: p.unmatched,
    cells, truth: { przed: truthOf(cfg, 'przed'), po: truthOf(cfg, 'po'), razem: truthOf(cfg, 'razem') }, ref,
  };
}

const cache = new WeakMap<World, Map<string, Result>>();
/** `analyze` z pamięcią podręczną (klatki animacji liczą to samo wiele razy). */
export function results(w: World, cfg: Cfg, ref: Ref = 'przed', adjustClip = false): Result {
  const m = cache.get(w) ?? new Map<string, Result>();
  cache.set(w, m);
  const k = `${ref}|${adjustClip}|${cfg.effect.join(',')}`;
  if (!m.has(k)) m.set(k, analyze(w, cfg, ref, adjustClip));
  return m.get(k)!;
}

/** Szansa przynależności do „po” i wagi w klasie z generatora (bez losowania). */
export function weightsOf(cfg: Cfg): { e: number; wA: number; wB: number }[] {
  const cb = counts(cfg.n, periodShares(cfg, false)), ca = counts(cfg.n, periodShares(cfg, true));
  return [0, 1, 2].map((h) => { const e = ca[h] / (ca[h] + cb[h]); return { e, wA: 1 / e, wB: 1 / (1 - e) }; });
}
/** Średnie z generatora (bez szumu): średnia przed, po i efekt surowy. */
export function cfgMeans(cfg: Cfg): { before: number; after: number; raw: number } {
  const sb = periodShares(cfg, false), sa = periodShares(cfg, true);
  const before = sb.reduce((a, s, h) => a + s * cellMean(cfg, 0, h, 0), 0);
  const after = sa.reduce((a, s, h) => a + s * cellMean(cfg, 1, h, 0), 0);
  return { before, after, raw: r2(after) - r2(before) };
}

/** Werdykt predykcji liczbowej: typowa pomyłka (efekt surowy) zawsze „daleko”. */
export function effectVerdict(g: number, truth: number, raw: number, hit = 0.05, near = 0.2): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= hit) return 'trafione';
  if (Math.abs(g - raw) < d) return 'daleko';
  return d <= near ? 'blisko' : 'daleko';
}
