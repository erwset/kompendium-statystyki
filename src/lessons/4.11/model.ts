/**
 * Lekcja 4.11 — model: PCG32 rozpisany na etapy (BigInt, wzorcowe Rng(42, 54)), „PCG w miniaturze” na stanach RANDU
 * (16 lampek wyjścia ze stanu 31-lampkowego), korelacja strumieni o tym samym ziarnie i SplitMix64. Bez tekstów.
 */
import { pearson } from '../../stats/describe';
import { LCG_PRESETS, MASK64, bigToBits, pcgOutputTrace, pcgStateStep, rotateRightBits, splitmix64Step } from '../../stats/generators';
import { Rng, streamSeed } from '../../stats/rng';

export const SEED = 42, STREAM = 54, INC = 2 * STREAM + 1, DEFAULT_SEED_411 = 42;
export const MUL = 6364136223846793005n;
export const XSH = 18, DROP = 27, ROT_BITS = 5, OUT_W = 32, STATE_W = 64;
export const N_RUNS = 10_000, STRIP = 64;

export const STEP_ORDER = ['silnik', 'wada', 'xor', 'gora', 'obrot', 'plaszczyzny', 'strumienie', 'splitmix', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const toBig = (hi: number, lo: number): bigint => (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0);
/** Stan PCG32 tuż przed pierwszym wynikiem (procedura startowa jak w `Rng`). */
export function pcgStart(seed: number, stream: number): bigint {
  const [h, l] = new Rng(seed, stream).getState();
  return toBig(h, l);
}
export const START = pcgStart(SEED, STREAM);
export const TRACE = pcgOutputTrace(START);
export const NEXT_STATE = pcgStateStep(START, BigInt(INC));
/** Pierwsze wyniki Rng(42, 54). */
export function firstOutputs(n: number, seed = SEED, stream = STREAM): number[] {
  const r = new Rng(seed, stream);
  return Array.from({ length: n }, () => r.next());
}

export const runsOf = (bits: ArrayLike<number>): number => {
  let runs = bits.length > 0 ? 1 : 0;
  for (let i = 1; i < bits.length; i++) if (bits[i] !== bits[i - 1]) runs++;
  return runs;
};
export const popCount64 = (x: bigint): number => bigToBits(x & MASK64, 64).reduce((a, b) => a + b, 0);

export interface LowBits { state: number[]; out: number[]; stateRuns: number; outRuns: number; outOnes: number }
const lowCache = new Map<string, LowBits>();
/** Najniższa lampka stanu (przed wynikiem) i najniższa lampka wyniku dla n kolejnych kroków. */
export function lowBits(seed = SEED, stream = STREAM, n = N_RUNS): LowBits {
  const key = `${seed}/${stream}/${n}`;
  const hit = lowCache.get(key);
  if (hit) return hit;
  const r = new Rng(seed, stream), state: number[] = [], out: number[] = [];
  for (let i = 0; i < n; i++) {
    state.push(r.getState()[1] & 1);
    out.push(r.next() & 1);
  }
  const res = { state, out, stateRuns: runsOf(state), outRuns: runsOf(out), outOnes: out.reduce((a, b) => a + b, 0) };
  lowCache.set(key, res);
  return res;
}

// ───────────── PCG w miniaturze na stanach RANDU ─────────────
export const RANDU = LCG_PRESETS.randu;
export const RANDU_SEED = 1, TRIPLES = 30_000, R_W = 31, T_W = 16, T_POS = 11, R_XSH = 7, R_ROT_BITS = 4, P_MAX = R_W - T_W;
export const COEF = [9, -6, 1] as const;
export const NEAR = 0.01, H_MIN = -6, H_MAX = 10, BIN = 0.05, BINS = Math.round((H_MAX - H_MIN) / BIN);
export const RANDOM_SHARE = 2 * NEAR;

export function randuStates(seed: number, n: number): Uint32Array {
  const s = new Uint32Array(n);
  s[0] = seed;
  for (let i = 1; i < n; i++) s[i] = (Number((BigInt(s[i - 1]) * BigInt(RANDU.multiplier)) % BigInt(RANDU.modulus)));
  return s;
}
let randuCache: Uint32Array | null = null;
export const RANDU_STATES = (): Uint32Array => (randuCache ??= randuStates(RANDU_SEED, TRIPLES + 2));

export interface MixCfg { xor: boolean; rot: boolean; p: number }
export const BASE: MixCfg = { xor: false, rot: false, p: T_POS };
/** 16 lampek wyjścia ze stanu 31-lampkowego: (XOR z przesunięciem o 7) → lampki p…p+15 → obrót o 4 najwyższe lampki stanu. */
export function miniOut(s: number, c: MixCfg): number {
  const x = c.xor ? ((s >>> R_XSH) ^ s) >>> 0 : s;
  const t = (x >>> c.p) & 0xffff;
  return c.rot ? rotateRightBits(t, s >>> (R_W - R_ROT_BITS), T_W) : t;
}

export interface PlaneStats { share: number; near: number; triples: number; runs: number; hist: number[]; maxBin: number }
/** Odsetek trójek przy płaszczyznach, serie najniższej lampki na 10 000 i histogram 9 × pierwsza − 6 × druga + trzecia. */
export function planeStats(outs: ArrayLike<number>, width: number): PlaneStats {
  const scale = 2 ** width, hist = new Array<number>(BINS).fill(0);
  let near = 0;
  const triples = outs.length - 2;
  for (let i = 0; i < triples; i++) {
    const v = (COEF[0] * outs[i] + COEF[1] * outs[i + 1] + COEF[2] * outs[i + 2]) / scale;
    if (Math.abs(v - Math.round(v)) < NEAR) near++;
    hist[Math.min(BINS - 1, Math.max(0, Math.floor((v - H_MIN) / BIN)))]++;
  }
  const low = Array.from({ length: Math.min(N_RUNS, outs.length) }, (_, i) => outs[i] & 1);
  return { share: near / triples, near, triples, runs: runsOf(low), hist, maxBin: Math.max(...hist) };
}
const miniCache = new Map<string, PlaneStats>();
export function miniStats(c: MixCfg): PlaneStats {
  const key = `${c.xor}/${c.rot}/${c.p}`;
  const hit = miniCache.get(key);
  if (hit) return hit;
  const st = RANDU_STATES(), outs = new Uint32Array(st.length);
  for (let i = 0; i < st.length; i++) outs[i] = miniOut(st[i], c);
  const res = planeStats(outs, T_W);
  miniCache.set(key, res);
  return res;
}
export const mixCount = (c: MixCfg): number => Number(c.xor) + Number(c.rot);

// ───────────── piaskownica: źródło 64-lampkowe (silnik PCG) ─────────────
/** Wyjście 32 lampek ze stanu 64-lampkowego: XOR z przesunięciem o xsh (0 = bez), lampki od p, obrót o 5 najwyższych. */
export function bigOut(s: bigint, xsh: number, p: number, rot: boolean): number {
  const x = xsh > 0 ? (s >> BigInt(xsh)) ^ s : s;
  const t = Number((x >> BigInt(p)) & 0xffffffffn);
  return rot ? rotateRightBits(t, Number(s >> BigInt(STATE_W - ROT_BITS)), OUT_W) : t;
}
export function pcgStates(seed: number, stream: number, n: number): bigint[] {
  const out: bigint[] = [pcgStart(seed, stream)], inc = BigInt(2 * stream + 1);
  for (let i = 1; i < n; i++) out.push(pcgStateStep(out[i - 1], inc));
  return out;
}

export type SandboxSource = 'pcg' | 'randu';
export interface SandboxCfg { src: SandboxSource; seed: number; stream: number; xsh: number; p: number; rot: boolean }
export interface SandboxRes {
  stateW: number; outW: number; rotBits: number; pMax: number; p: number;
  first: { state: bigint; xored: bigint; taken: number; rotation: number; output: number };
  stats: PlaneStats;
}
const pcgStateCache = new Map<string, bigint[]>();
/** Piaskownica: dowolne ustawienie etapów wyjścia na stanach silnika PCG (64 → 32 lampki) albo RANDU (31 → 16 lampek). */
export function sandboxRun(c: SandboxCfg): SandboxRes {
  const big = c.src === 'pcg';
  const stateW = big ? STATE_W : R_W, outW = big ? OUT_W : T_W, rotBits = big ? ROT_BITS : R_ROT_BITS, pMax = stateW - outW;
  const p = Math.min(Math.max(0, Math.round(c.p)), pMax), xsh = Math.max(0, Math.round(c.xsh));
  const outs = new Uint32Array(TRIPLES + 2);
  let first: SandboxRes['first'];
  if (big) {
    const key = `${c.seed}/${c.stream}`;
    let st = pcgStateCache.get(key);
    if (!st) { st = pcgStates(c.seed, c.stream, TRIPLES + 2); pcgStateCache.set(key, st); }
    for (let i = 0; i < st.length; i++) outs[i] = bigOut(st[i], xsh, p, c.rot);
    const s = st[0], x = xsh > 0 ? (s >> BigInt(xsh)) ^ s : s;
    first = { state: s, xored: x, taken: Number((x >> BigInt(p)) & 0xffffffffn), rotation: c.rot ? Number(s >> BigInt(STATE_W - ROT_BITS)) : 0, output: outs[0] };
  } else {
    const st = RANDU_STATES(), cfg = (s: number): number => {
      const x = xsh > 0 ? ((s >>> xsh) ^ s) >>> 0 : s;
      const t = (x >>> p) & 0xffff;
      return c.rot ? rotateRightBits(t, s >>> (R_W - R_ROT_BITS), T_W) : t;
    };
    for (let i = 0; i < st.length; i++) outs[i] = cfg(st[i]);
    const s = st[0], x = xsh > 0 ? ((s >>> xsh) ^ s) >>> 0 : s;
    first = { state: BigInt(s), xored: BigInt(x), taken: (x >>> p) & 0xffff, rotation: c.rot ? s >>> (R_W - R_ROT_BITS) : 0, output: outs[0] };
  }
  return { stateW, outW, rotBits, pMax, p, first, stats: planeStats(outs, outW) };
}

// ───────────── strumienie o tym samym ziarnie ─────────────
export const CORR_A = 0, CORR_B = 3, CORR_POS = 22, CORR_SEEDS = 1000, STREAM_GAP = CORR_B - CORR_A, FAN = 4;
export interface StreamPairs { xs: number[]; ys: number[]; r: number }
/** Liczba nr `pos` ze strumienia a i ze strumienia b dla ziaren seed, seed + 1, …; `mixed` — ziarno przez streamSeed. */
export function streamPairs(seed: number, a: number, b: number, mixed: boolean, n = CORR_SEEDS, pos = CORR_POS): StreamPairs {
  const xs: number[] = [], ys: number[] = [];
  const nth = (s: number, k: number): number => {
    const r = new Rng(mixed ? streamSeed(s, k) : s, k);
    for (let i = 1; i < pos; i++) r.next();
    return r.float();
  };
  for (let i = 0; i < n; i++) {
    xs.push(nth(seed + i, a));
    ys.push(nth(seed + i, b));
  }
  return { xs, ys, r: pearson(xs, ys) };
}

// ───────────── SplitMix64 ─────────────
export const GOLDEN = 0x9e3779b97f4a7c15n;
export const SM_SEEDS = [0, 1, 2, 3] as const;
export const SM = SM_SEEDS.map((k) => splitmix64Step(BigInt(k)));
export const SM_DIFF = SM.slice(1).map((s, i) => popCount64(s.output ^ SM[i].output));

// ───────────── pułapka 1: trójki z trzech źródeł ─────────────
export const PROJ_N = 2000;
export type Triple = readonly [number, number, number];
export type ProjSource = 'randu' | 'silnik' | 'pcg';
const projCache = new Map<ProjSource, Triple[]>();
const triplesOf = (u: number[]): Triple[] => Array.from({ length: PROJ_N }, (_, i) => [u[3 * i], u[3 * i + 1], u[3 * i + 2]] as const);
/** Rozłączne trójki kolejnych liczb 0–1: stany RANDU, górne 32 lampki stanów silnika PCG, wyniki PCG32. */
export function projTriples(src: ProjSource): Triple[] {
  const hit = projCache.get(src);
  if (hit) return hit;
  const n = 3 * PROJ_N;
  const u = src === 'randu' ? Array.from(RANDU_STATES().subarray(0, n), (s) => s / RANDU.modulus)
    : src === 'silnik' ? pcgStates(SEED, STREAM, n).map((s) => Number(s >> 32n) / 2 ** 32)
      : firstOutputs(n).map((x) => x / 2 ** 32);
  const res = triplesOf(u);
  projCache.set(src, res);
  return res;
}
/** Odsetek trójek przy płaszczyznach RANDU (9 × pierwsza − 6 × druga + trzecia blisko liczby całkowitej). */
export const projShare = (t: Triple[]): number =>
  t.filter((p) => { const v = COEF[0] * p[0] + COEF[1] * p[1] + COEF[2] * p[2]; return Math.abs(v - Math.round(v)) < NEAR; }).length / t.length;

// ───────────── zadanie 3 ─────────────
export const T3_STREAM = 7;

// ───────────── zadanie 2 ─────────────
export const T2_STATE = 0xa3f0000000000000n;
export const T2_ROT = Number(T2_STATE >> BigInt(STATE_W - ROT_BITS));
export const T2_TOP4 = Number(T2_STATE >> 60n), T2_BYTE = Number(T2_STATE >> 56n), T2_LOW5 = T2_BYTE & 31;
